from __future__ import annotations
import datetime
import io
import secrets
import uuid
from typing import Any, Dict, List, Optional

import openpyxl
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import and_, asc, case, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import (
    check_project_permission,
    get_accessible_projects_query,
    get_current_user,
    get_effective_role_and_permissions,
)
from app.db.session import get_db
from app.models import (
    Attachment,
    EmailRoutingRule,
    MeetingNote,
    MeetingNoteTicket,
    Project,
    ProjectCategory,
    ProjectModule,
    Team,
    Ticket,
    TicketComment,
    User,
    WorkflowStatus,
)
from app.services.audit_service import record_audit
from app.services.email_service import email_dispatcher

router = APIRouter(tags=["Manual Ticketing, Feedback & Meeting Notes"])


class TicketCreate(BaseModel):
    project_id: uuid.UUID
    module_id: Optional[uuid.UUID] = None
    category_id: Optional[uuid.UUID] = None
    severity: str = Field("medium", pattern="^(critical|high|medium|low)$")
    subject: str = Field(..., min_length=3, max_length=240)
    original_description: str = Field(..., min_length=3)
    bs_translated_brief: Optional[str] = None
    is_client_visible: bool = True
    deadline_date: Optional[datetime.date] = None
    assigned_team_id: Optional[uuid.UUID] = None
    action_owner_id: Optional[uuid.UUID] = None
    source: Optional[str] = None
    custom_fields: Dict[str, Any] = Field(default_factory=dict)


class TicketUpdate(BaseModel):
    module_id: Optional[uuid.UUID] = None
    category_id: Optional[uuid.UUID] = None
    status_id: Optional[uuid.UUID] = None
    severity: Optional[str] = Field(None, pattern="^(critical|high|medium|low)$")
    subject: Optional[str] = None
    bs_translated_brief: Optional[str] = None
    remarks: Optional[str] = None
    client_status_note: Optional[str] = None
    is_client_visible: Optional[bool] = None
    is_blocked: Optional[bool] = None
    blocker_reason: Optional[str] = None
    deadline_date: Optional[datetime.date] = None
    assigned_team_id: Optional[uuid.UUID] = None
    action_owner_id: Optional[uuid.UUID] = None


class BulkTicketUpdate(BaseModel):
    ticket_ids: List[uuid.UUID] = Field(..., min_length=1)
    status_id: Optional[uuid.UUID] = None
    action_owner_id: Optional[uuid.UUID] = None
    assigned_team_id: Optional[uuid.UUID] = None
    deadline_date: Optional[datetime.date] = None
    remarks: Optional[str] = None


class CommentCreate(BaseModel):
    content: str = Field(..., min_length=1)
    visibility: str = Field("client_public", pattern="^(client_public|bs_internal|dev_internal)$")
    is_clarification_request: bool = False


class MeetingNoteCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    meeting_date: Optional[datetime.datetime] = None
    attendees: List[str] = Field(default_factory=list)
    summary: str = Field(..., min_length=3)
    action_items: List[Dict[str, Any]] = Field(default_factory=list)
    ticket_ids: List[uuid.UUID] = Field(default_factory=list)


async def _build_filtered_ticket_stmt(
    db: AsyncSession,
    user: User,
    *,
    project_id: Optional[uuid.UUID] = None,
    space_type: Optional[str] = None,
    module_id: Optional[uuid.UUID] = None,
    category_id: Optional[uuid.UUID] = None,
    severity: Optional[str] = None,
    status_id: Optional[uuid.UUID] = None,
    raised_by: Optional[str] = None,
    source: Optional[str] = None,
    date_from: Optional[datetime.date] = None,
    date_to: Optional[datetime.date] = None,
    search: Optional[str] = None,
    only_mine: bool = False,
    only_blocked: bool = False,
):
    role, _ = await get_effective_role_and_permissions(db, user, project_id)
    proj_subq = (await get_accessible_projects_query(db, user)).with_only_columns(Project.id)

    stmt = (
        select(Ticket, Project, ProjectModule, ProjectCategory, WorkflowStatus, User)
        .join(Project, Ticket.project_id == Project.id)
        .outerjoin(ProjectModule, Ticket.module_id == ProjectModule.id)
        .outerjoin(ProjectCategory, Ticket.category_id == ProjectCategory.id)
        .join(WorkflowStatus, Ticket.status_id == WorkflowStatus.id)
        .outerjoin(User, Ticket.action_owner_id == User.id)
        .where(Ticket.is_deleted.is_(False), Ticket.project_id.in_(proj_subq))
    )

    if role.dashboard_archetype == "client":
        stmt = stmt.where(Ticket.is_client_visible.is_(True), Project.space_type == "external")

    if project_id:
        stmt = stmt.where(Ticket.project_id == project_id)
    if space_type:
        stmt = stmt.where(Project.space_type == space_type)
    if module_id:
        stmt = stmt.where(Ticket.module_id == module_id)
    if category_id:
        stmt = stmt.where(Ticket.category_id == category_id)
    if severity:
        stmt = stmt.where(Ticket.severity == severity)
    if status_id:
        stmt = stmt.where(Ticket.status_id == status_id)
    if raised_by:
        stmt = stmt.where(Ticket.raised_by_name.ilike(f"%{raised_by.strip()}%"))
    if source:
        stmt = stmt.where(Ticket.source == source)
    if date_from:
        stmt = stmt.where(func.date(Ticket.created_at) >= date_from)
    if date_to:
        stmt = stmt.where(func.date(Ticket.created_at) <= date_to)
    if only_mine:
        stmt = stmt.where(or_(Ticket.action_owner_id == user.id, Ticket.raised_by_id == user.id))
    if only_blocked:
        stmt = stmt.where(Ticket.is_blocked.is_(True))
    if search:
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Ticket.ticket_number.ilike(q),
                Ticket.subject.ilike(q),
                Ticket.original_description.ilike(q),
                Ticket.raised_by_name.ilike(q),
            )
        )

    return stmt, role


async def _serialize_ticket_row(
    db: AsyncSession,
    row,
    archetype: str,
    routing_map: Dict[tuple[uuid.UUID, Optional[uuid.UUID]], EmailRoutingRule],
    att_map: Dict[uuid.UUID, List[Dict[str, Any]]],
) -> Dict[str, Any]:
    t, p, mod, cat, ws, owner = row
    is_client = archetype == "client"
    rule = routing_map.get((t.project_id, t.module_id)) or routing_map.get((t.project_id, None))

    # Aging calculation
    aging_mins = t.aging_minutes
    if ws.is_aging and not ws.is_closed:
        delta = datetime.datetime.now(datetime.timezone.utc) - t.status_changed_at
        aging_mins += max(0, int(delta.total_seconds() // 60))

    return {
        "id": str(t.id),
        "serial_no": t.serial_no,
        "ticket_number": t.ticket_number,
        "ticket_token": t.ticket_token,
        "project": {"id": str(p.id), "code": p.code, "name": p.name, "space_type": p.space_type},
        "module": {"id": str(mod.id), "name": mod.name} if mod else None,
        "category": {"id": str(cat.id), "name": cat.name} if cat else None,
        "status": {
            "id": str(ws.id),
            "name": ws.client_label if is_client else ws.name,
            "raw_name": ws.name,
            "client_label": ws.client_label,
            "is_closed": ws.is_closed,
            "is_aging": ws.is_aging,
            "requires_deadline": ws.requires_deadline,
            "requires_remarks": ws.requires_remarks,
        },
        "severity": t.severity,
        "source": t.source,
        "raised_by_perspective": t.raised_by_perspective,
        "subject": t.subject,
        "original_description": t.original_description,
        "bs_translated_brief": None if is_client else t.bs_translated_brief,
        "remarks": None if is_client else t.remarks,
        "client_status_note": t.client_status_note,
        "is_client_visible": t.is_client_visible,
        "is_blocked": False if is_client else t.is_blocked,
        "blocker_reason": None if is_client else t.blocker_reason,
        "deadline_date": t.deadline_date.isoformat() if t.deadline_date else None,
        "raised_by_name": t.raised_by_name,
        "assigned_team_id": str(t.assigned_team_id) if t.assigned_team_id else None,
        "custom_fields": t.custom_fields or {},
        "action_owner": (
            None
            if is_client or not owner
            else {"id": str(owner.id), "name": owner.name, "initials": owner.initials, "email": owner.email}
        ),
        "routing_preview": (
            None
            if is_client or not rule
            else {"leader": rule.leader_name, "to_emails": rule.to_emails, "cc_emails": rule.cc_emails}
        ),
        "attachments": att_map.get(t.id, []),
        "aging_minutes": aging_mins,
        "created_at": t.created_at.isoformat(),
        "updated_at": t.updated_at.isoformat(),
    }


@router.get("/tickets")
async def list_tickets(
    project_id: Optional[uuid.UUID] = Query(None),
    space_type: Optional[str] = Query(None),
    module_id: Optional[uuid.UUID] = Query(None),
    category_id: Optional[uuid.UUID] = Query(None),
    severity: Optional[str] = Query(None),
    status_id: Optional[uuid.UUID] = Query(None),
    raised_by: Optional[str] = Query(None),
    source: Optional[str] = Query(None),
    date_from: Optional[datetime.date] = Query(None),
    date_to: Optional[datetime.date] = Query(None),
    search: Optional[str] = Query(None),
    only_mine: bool = Query(False),
    only_blocked: bool = Query(False),
    sort_by: str = Query(
        "serial_no",
        pattern="^(serial_no|project|module|category|created_at|severity|raised_by|subject|status|deadline_date)$",
    ),
    sort_dir: str = Query("desc", pattern="^(asc|desc)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt, role = await _build_filtered_ticket_stmt(
        db,
        user,
        project_id=project_id,
        space_type=space_type,
        module_id=module_id,
        category_id=category_id,
        severity=severity,
        status_id=status_id,
        raised_by=raised_by,
        source=source,
        date_from=date_from,
        date_to=date_to,
        search=search,
        only_mine=only_mine,
        only_blocked=only_blocked,
    )

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = (await db.execute(count_stmt)).scalar_one()

    severity_rank = case(
        (Ticket.severity == "critical", 4),
        (Ticket.severity == "high", 3),
        (Ticket.severity == "medium", 2),
        else_=1,
    )
    sort_column_map = {
        "serial_no": Ticket.serial_no,
        "project": Project.name,
        "module": ProjectModule.name,
        "category": ProjectCategory.name,
        "created_at": Ticket.created_at,
        "severity": severity_rank,
        "raised_by": Ticket.raised_by_name,
        "subject": Ticket.subject,
        "status": WorkflowStatus.sort_order,
        "deadline_date": Ticket.deadline_date,
    }
    sort_col = sort_column_map.get(sort_by, Ticket.serial_no)
    primary_order = asc(sort_col).nullslast() if sort_dir == "asc" else desc(sort_col).nullslast()
    order_clauses = [primary_order]
    if sort_by != "serial_no":
        order_clauses.append(desc(Ticket.serial_no))

    rows = (
        await db.execute(
            stmt.order_by(*order_clauses).offset((page - 1) * page_size).limit(page_size)
        )
    ).all()

    ticket_ids = [r[0].id for r in rows]
    proj_ids = list({r[0].project_id for r in rows})

    routing_map: Dict[tuple[uuid.UUID, Optional[uuid.UUID]], EmailRoutingRule] = {}
    if proj_ids:
        rules = (
            await db.execute(
                select(EmailRoutingRule).where(EmailRoutingRule.project_id.in_(proj_ids), EmailRoutingRule.is_active.is_(True))
            )
        ).scalars().all()
        for rule in rules:
            routing_map[(rule.project_id, rule.module_id)] = rule

    att_map: Dict[uuid.UUID, List[Dict[str, Any]]] = {}
    if ticket_ids:
        atts = (
            await db.execute(select(Attachment).where(Attachment.ticket_id.in_(ticket_ids)))
        ).scalars().all()
        for a in atts:
            att_map.setdefault(a.ticket_id, []).append({
                "id": str(a.id),
                "file_name": a.file_name,
                "mime_type": a.mime_type,
                "size_bytes": a.size_bytes,
                "scan_verdict": a.scan_verdict,
                "is_resolution_proof": a.is_resolution_proof,
            })

    data = [await _serialize_ticket_row(db, r, role.dashboard_archetype, routing_map, att_map) for r in rows]
    return {"data": data, "total": total, "page": page, "page_size": page_size}


@router.get("/tickets/survey-charts")
async def get_survey_charts(
    project_id: Optional[uuid.UUID] = Query(None),
    space_type: Optional[str] = Query(None),
    module_id: Optional[uuid.UUID] = Query(None),
    severity: Optional[str] = Query(None),
    status_id: Optional[uuid.UUID] = Query(None),
    raised_by: Optional[str] = Query(None),
    date_from: Optional[datetime.date] = Query(None),
    date_to: Optional[datetime.date] = Query(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Live Survey Charts computed directly from the active filter selection."""
    stmt, _ = await _build_filtered_ticket_stmt(
        db,
        user,
        project_id=project_id,
        space_type=space_type,
        module_id=module_id,
        severity=severity,
        status_id=status_id,
        raised_by=raised_by,
        date_from=date_from,
        date_to=date_to,
    )
    rows = (await db.execute(stmt)).all()

    by_module: Dict[str, int] = {}
    by_severity: Dict[str, int] = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    by_status: Dict[str, int] = {}
    by_date: Dict[str, int] = {}

    for t, _p, mod, _cat, ws, _owner in rows:
        m_name = mod.name if mod else "Unassigned Module"
        by_module[m_name] = by_module.get(m_name, 0) + 1
        by_severity[t.severity] = by_severity.get(t.severity, 0) + 1
        by_status[ws.name] = by_status.get(ws.name, 0) + 1
        d_key = t.created_at.date().isoformat()
        by_date[d_key] = by_date.get(d_key, 0) + 1

    return {
        "total": len(rows),
        "by_module": [{"name": k, "count": v} for k, v in sorted(by_module.items(), key=lambda x: -x[1])],
        "by_severity": [{"name": k, "count": v} for k, v in by_severity.items()],
        "by_status": [{"name": k, "count": v} for k, v in by_status.items()],
        "by_date": [{"date": k, "count": v} for k, v in sorted(by_date.items())],
    }


@router.get("/tickets/export.xlsx")
async def export_tickets_excel(
    project_id: Optional[uuid.UUID] = Query(None),
    space_type: Optional[str] = Query(None),
    module_id: Optional[uuid.UUID] = Query(None),
    severity: Optional[str] = Query(None),
    status_id: Optional[uuid.UUID] = Query(None),
    search: Optional[str] = Query(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt, role = await _build_filtered_ticket_stmt(
        db,
        user,
        project_id=project_id,
        space_type=space_type,
        module_id=module_id,
        severity=severity,
        status_id=status_id,
        search=search,
    )
    rows = (await db.execute(stmt.order_by(desc(Ticket.serial_no)).limit(2000))).all()
    is_client = role.dashboard_archetype == "client"

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Feedback Export"

    headers = [
        "Sl No", "Ticket #", "Project", "Module", "Category", "Severity",
        "Status", "Raised By", "Created At", "Deadline", "Description",
    ]
    if not is_client:
        headers.extend(["Action Owner", "BS Translated Brief", "Remarks", "Blocked"])
    ws.append(headers)

    for t, p, mod, cat, st, owner in rows:
        row_vals = [
            t.serial_no,
            t.ticket_number,
            p.name,
            mod.name if mod else "-",
            cat.name if cat else "-",
            t.severity.upper(),
            st.client_label if is_client else st.name,
            t.raised_by_name,
            t.created_at.strftime("%Y-%m-%d %H:%M"),
            t.deadline_date.isoformat() if t.deadline_date else "-",
            t.original_description,
        ]
        if not is_client:
            row_vals.extend([
                owner.name if owner else "Unassigned",
                t.bs_translated_brief or "",
                t.remarks or "",
                "Yes" if t.is_blocked else "No",
            ])
        ws.append(row_vals)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=opsdesk_feedback_export.xlsx"},
    )


@router.post("/tickets", status_code=status.HTTP_201_CREATED)
async def create_ticket(
    payload: TicketCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = (await db.execute(select(Project).where(Project.id == payload.project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    role, perms = await check_project_permission(db, user, proj)
    is_client = role.dashboard_archetype == "client"

    # Enforce exclusive module & category belong to this project
    mod_obj: Optional[ProjectModule] = None
    if payload.module_id:
        mod_obj = (
            await db.execute(
                select(ProjectModule).where(ProjectModule.id == payload.module_id, ProjectModule.project_id == proj.id)
            )
        ).scalar_one_or_none()
        if not mod_obj:
            raise HTTPException(status_code=400, detail="Module does not belong to selected project")
        if is_client and mod_obj.visibility == "internal_only":
            raise HTTPException(status_code=403, detail="Module is internal-only")

    if payload.category_id:
        cat_obj = (
            await db.execute(
                select(ProjectCategory).where(ProjectCategory.id == payload.category_id, ProjectCategory.project_id == proj.id)
            )
        ).scalar_one_or_none()
        if not cat_obj:
            raise HTTPException(status_code=400, detail="Category does not belong to selected project")
        if is_client and cat_obj.visibility == "internal_only":
            raise HTTPException(status_code=403, detail="Category is internal-only")

    open_status = (
        await db.execute(
            select(WorkflowStatus)
            .where(or_(WorkflowStatus.project_id == proj.id, WorkflowStatus.project_id.is_(None)), WorkflowStatus.status == "active")
            .order_by(WorkflowStatus.sort_order.asc())
        )
    ).scalars().first()
    if not open_status:
        raise HTTPException(status_code=500, detail="No active workflow statuses configured")

    # Determine default owner/team from module if not explicitly assigned
    action_owner_id = None if is_client else payload.action_owner_id
    assigned_team_id = None if is_client else payload.assigned_team_id
    if not action_owner_id and mod_obj and mod_obj.default_assignee_id:
        action_owner_id = mod_obj.default_assignee_id
    if not assigned_team_id and mod_obj and mod_obj.default_team_id:
        assigned_team_id = mod_obj.default_team_id

    rand_num = secrets.randbelow(90000) + 10000
    ticket_num = f"{proj.code}-{rand_num}"
    ticket = Ticket(
        ticket_number=ticket_num,
        ticket_token=f"tk-{secrets.token_hex(6)}",
        project_id=proj.id,
        module_id=payload.module_id,
        category_id=payload.category_id,
        status_id=open_status.id,
        severity=payload.severity,
        source=payload.source or ("client_portal" if is_client else f"{role.ticket_form_mode}_portal"),
        raised_by_perspective=role.ticket_form_mode,
        subject=payload.subject.strip(),
        original_description=payload.original_description.strip(),
        bs_translated_brief=None if is_client else payload.bs_translated_brief,
        is_client_visible=True if is_client else payload.is_client_visible,
        deadline_date=None if is_client else payload.deadline_date,
        raised_by_id=user.id,
        raised_by_name=user.name,
        assigned_team_id=assigned_team_id,
        action_owner_id=action_owner_id,
        custom_fields=payload.custom_fields,
    )
    db.add(ticket)
    await db.flush()

    await record_audit(
        db,
        actor=user,
        action="ticket.created",
        entity_type="ticket",
        entity_id=str(ticket.id),
        project_id=proj.id,
        ticket_id=ticket.id,
        ticket_serial_no=ticket.serial_no,
        module_name=mod_obj.name if mod_obj else None,
        what_changed=f"Raised #{ticket.ticket_number} ({ticket.severity}) in {proj.name}",
    )

    await email_dispatcher.notify_ticket_event(
        db,
        ticket=ticket,
        event_type="new_feedback",
        headline="New Feedback / Ticket Registered",
        intro=f"{user.name} raised #{ticket.ticket_number} in {proj.name}: {ticket.subject}",
        extra_to=[user.email] if is_client else None,
    )

    await db.commit()
    await db.refresh(ticket)
    return {
        "status": "success",
        "ticket": {"id": str(ticket.id), "serial_no": ticket.serial_no, "ticket_number": ticket.ticket_number},
    }


@router.get("/tickets/{ticket_id}")
async def get_ticket_detail(
    ticket_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    row = (
        await db.execute(
            select(Ticket, Project, ProjectModule, ProjectCategory, WorkflowStatus, User)
            .join(Project, Ticket.project_id == Project.id)
            .outerjoin(ProjectModule, Ticket.module_id == ProjectModule.id)
            .outerjoin(ProjectCategory, Ticket.category_id == ProjectCategory.id)
            .join(WorkflowStatus, Ticket.status_id == WorkflowStatus.id)
            .outerjoin(User, Ticket.action_owner_id == User.id)
            .where(Ticket.id == ticket_id, Ticket.is_deleted.is_(False))
        )
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Ticket not found")

    t, p, *_ = row
    role, _ = await check_project_permission(db, user, p)
    if role.dashboard_archetype == "client" and not t.is_client_visible:
        raise HTTPException(status_code=403, detail="Ticket is internal-only")

    rules = (
        await db.execute(select(EmailRoutingRule).where(EmailRoutingRule.project_id == p.id, EmailRoutingRule.is_active.is_(True)))
    ).scalars().all()
    routing_map = {(r.project_id, r.module_id): r for r in rules}
    atts = (await db.execute(select(Attachment).where(Attachment.ticket_id == t.id))).scalars().all()
    att_map = {
        t.id: [
            {
                "id": str(a.id),
                "file_name": a.file_name,
                "mime_type": a.mime_type,
                "size_bytes": a.size_bytes,
                "scan_verdict": a.scan_verdict,
                "is_resolution_proof": a.is_resolution_proof,
            }
            for a in atts
        ]
    }
    data = await _serialize_ticket_row(db, row, role.dashboard_archetype, routing_map, att_map)

    c_stmt = select(TicketComment).where(TicketComment.ticket_id == t.id).order_by(TicketComment.created_at.asc())
    if role.dashboard_archetype == "client":
        c_stmt = c_stmt.where(TicketComment.visibility == "client_public")
    comments = (await db.execute(c_stmt)).scalars().all()
    data["comments"] = [
        {
            "id": str(c.id),
            "author_name": c.author_name,
            "author_role_label": c.author_role_label,
            "visibility": c.visibility,
            "content": c.content,
            "is_clarification_request": c.is_clarification_request,
            "created_at": c.created_at.isoformat(),
        }
        for c in comments
    ]

    if role.dashboard_archetype != "client":
        mn_rows = (
            await db.execute(
                select(MeetingNote)
                .join(MeetingNoteTicket, MeetingNoteTicket.meeting_note_id == MeetingNote.id)
                .where(MeetingNoteTicket.ticket_id == t.id)
            )
        ).scalars().all()
        data["meeting_notes"] = [
            {"id": str(m.id), "title": m.title, "meeting_date": m.meeting_date.isoformat(), "summary": m.summary}
            for m in mn_rows
        ]
    else:
        data["meeting_notes"] = []

    return {"ticket": data}


@router.patch("/tickets/{ticket_id}")
async def update_ticket(
    ticket_id: uuid.UUID,
    payload: TicketUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ticket = (await db.execute(select(Ticket).where(Ticket.id == ticket_id, Ticket.is_deleted.is_(False)))).scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    proj = (await db.execute(select(Project).where(Project.id == ticket.project_id))).scalar_one()
    role, perms = await check_project_permission(db, user, proj)
    if role.dashboard_archetype == "client":
        raise HTTPException(status_code=403, detail="Clients cannot directly mutate ticket triage fields")

    changes: List[str] = []
    old_status = (await db.execute(select(WorkflowStatus).where(WorkflowStatus.id == ticket.status_id))).scalar_one()
    old_owner_id = ticket.action_owner_id

    if payload.module_id is not None and payload.module_id != ticket.module_id:
        mod = (
            await db.execute(select(ProjectModule).where(ProjectModule.id == payload.module_id, ProjectModule.project_id == proj.id))
        ).scalar_one_or_none()
        if not mod:
            raise HTTPException(status_code=400, detail="Module does not belong to ticket project")
        ticket.module_id = mod.id
        changes.append(f"module -> {mod.name}")

    if payload.category_id is not None and payload.category_id != ticket.category_id:
        cat = (
            await db.execute(select(ProjectCategory).where(ProjectCategory.id == payload.category_id, ProjectCategory.project_id == proj.id))
        ).scalar_one_or_none()
        if not cat:
            raise HTTPException(status_code=400, detail="Category does not belong to ticket project")
        ticket.category_id = cat.id
        changes.append(f"category -> {cat.name}")

    if payload.severity is not None and payload.severity != ticket.severity:
        changes.append(f"severity: {ticket.severity} -> {payload.severity}")
        ticket.severity = payload.severity

    if payload.subject is not None:
        ticket.subject = payload.subject.strip()
    if payload.bs_translated_brief is not None:
        ticket.bs_translated_brief = payload.bs_translated_brief
        changes.append("updated BS translated brief")
    if payload.remarks is not None:
        ticket.remarks = payload.remarks
        changes.append("updated remarks")
    if payload.client_status_note is not None:
        ticket.client_status_note = payload.client_status_note
        changes.append("updated client status note")
    if payload.is_client_visible is not None:
        ticket.is_client_visible = payload.is_client_visible
    if payload.is_blocked is not None:
        ticket.is_blocked = payload.is_blocked
        changes.append(f"blocked -> {payload.is_blocked}")
    if payload.blocker_reason is not None:
        ticket.blocker_reason = payload.blocker_reason
    if payload.deadline_date is not None:
        ticket.deadline_date = payload.deadline_date
        changes.append(f"deadline -> {payload.deadline_date.isoformat()}")
    if payload.assigned_team_id is not None:
        ticket.assigned_team_id = payload.assigned_team_id
    if payload.action_owner_id is not None and payload.action_owner_id != ticket.action_owner_id:
        ticket.action_owner_id = payload.action_owner_id
        changes.append("reassigned action owner")

    status_changed = False
    new_status = old_status
    if payload.status_id is not None and payload.status_id != ticket.status_id:
        ws = (await db.execute(select(WorkflowStatus).where(WorkflowStatus.id == payload.status_id))).scalar_one_or_none()
        if not ws:
            raise HTTPException(status_code=404, detail="Target status not found")
        if ws.requires_remarks and not (payload.remarks or ticket.remarks):
            raise HTTPException(status_code=422, detail=f"Status '{ws.name}' requires remarks before saving")
        if ws.requires_deadline and not (payload.deadline_date or ticket.deadline_date):
            raise HTTPException(status_code=422, detail=f"Status '{ws.name}' requires a deadline date before saving")

        # Accumulate aging if leaving an aging status
        now = datetime.datetime.now(datetime.timezone.utc)
        if old_status.is_aging and not old_status.is_closed:
            ticket.aging_minutes += max(0, int((now - ticket.status_changed_at).total_seconds() // 60))
        ticket.status_id = ws.id
        ticket.status_changed_at = now
        status_changed = True
        new_status = ws
        changes.append(f"status: {old_status.name} -> {ws.name}")

    if changes:
        await record_audit(
            db,
            actor=user,
            action="ticket.updated",
            entity_type="ticket",
            entity_id=str(ticket.id),
            project_id=proj.id,
            ticket_id=ticket.id,
            ticket_serial_no=ticket.serial_no,
            what_changed=f"Updated #{ticket.ticket_number}: {', '.join(changes)}",
        )

    if status_changed:
        await email_dispatcher.notify_ticket_event(
            db,
            ticket=ticket,
            event_type="status_change",
            headline=f"Status Updated: {new_status.name}",
            intro=f"#{ticket.ticket_number} moved from '{old_status.name}' to '{new_status.name}' by {user.name}.",
        )
    if ticket.action_owner_id and ticket.action_owner_id != old_owner_id:
        await email_dispatcher.notify_ticket_event(
            db,
            ticket=ticket,
            event_type="assignment",
            headline="Ticket Assigned",
            intro=f"#{ticket.ticket_number} has been assigned in {proj.name}.",
        )

    await db.commit()
    return {"status": "success"}


@router.post("/tickets/bulk-update")
async def bulk_update_tickets(
    payload: BulkTicketUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    role, perms = await get_effective_role_and_permissions(db, user)
    if role.dashboard_archetype == "client":
        raise HTTPException(status_code=403, detail="Not permitted")

    tickets = (
        await db.execute(select(Ticket).where(Ticket.id.in_(payload.ticket_ids), Ticket.is_deleted.is_(False)))
    ).scalars().all()
    if not tickets:
        raise HTTPException(status_code=404, detail="No matching tickets found")

    target_status: Optional[WorkflowStatus] = None
    if payload.status_id:
        target_status = (await db.execute(select(WorkflowStatus).where(WorkflowStatus.id == payload.status_id))).scalar_one_or_none()
        if not target_status:
            raise HTTPException(status_code=404, detail="Target status not found")

    now = datetime.datetime.now(datetime.timezone.utc)
    for t in tickets:
        if payload.action_owner_id:
            t.action_owner_id = payload.action_owner_id
        if payload.assigned_team_id:
            t.assigned_team_id = payload.assigned_team_id
        if payload.deadline_date:
            t.deadline_date = payload.deadline_date
        if payload.remarks:
            t.remarks = payload.remarks
        if target_status:
            t.status_id = target_status.id
            t.status_changed_at = now

    await record_audit(
        db,
        actor=user,
        action="ticket.bulk_updated",
        entity_type="ticket",
        entity_id=",".join(str(t.id) for t in tickets),
        what_changed=f"Bulk updated {len(tickets)} tickets",
    )
    await db.commit()
    return {"status": "success", "updated_count": len(tickets)}


@router.delete("/tickets/{ticket_id}")
async def soft_delete_ticket(
    ticket_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ticket = (await db.execute(select(Ticket).where(Ticket.id == ticket_id, Ticket.is_deleted.is_(False)))).scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    proj = (await db.execute(select(Project).where(Project.id == ticket.project_id))).scalar_one()
    await check_project_permission(db, user, proj, "ticket:delete")

    ticket.is_deleted = True
    ticket.deleted_at = datetime.datetime.now(datetime.timezone.utc)
    ticket.deleted_by_id = user.id

    await record_audit(
        db,
        actor=user,
        action="ticket.deleted",
        entity_type="ticket",
        entity_id=str(ticket.id),
        project_id=proj.id,
        ticket_id=ticket.id,
        ticket_serial_no=ticket.serial_no,
        what_changed=f"Soft-deleted #{ticket.ticket_number} ({ticket.subject})",
        details={"recoverable": True, "ticket_number": ticket.ticket_number, "subject": ticket.subject},
    )
    await db.commit()
    return {"status": "success", "recoverable": True}


@router.post("/tickets/{ticket_id}/comments", status_code=status.HTTP_201_CREATED)
async def add_ticket_comment(
    ticket_id: uuid.UUID,
    payload: CommentCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ticket = (await db.execute(select(Ticket).where(Ticket.id == ticket_id, Ticket.is_deleted.is_(False)))).scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    proj = (await db.execute(select(Project).where(Project.id == ticket.project_id))).scalar_one()
    role, _ = await check_project_permission(db, user, proj)

    vis = "client_public" if role.dashboard_archetype == "client" else payload.visibility
    comment = TicketComment(
        ticket_id=ticket.id,
        author_id=user.id,
        author_name=user.name,
        author_role_label=role.name,
        visibility=vis,
        content=payload.content.strip(),
        is_clarification_request=payload.is_clarification_request,
    )
    db.add(comment)

    await record_audit(
        db,
        actor=user,
        action="ticket.comment_added",
        entity_type="ticket",
        entity_id=str(ticket.id),
        project_id=proj.id,
        ticket_id=ticket.id,
        ticket_serial_no=ticket.serial_no,
        what_changed=f"Added {vis} comment on #{ticket.ticket_number}",
    )
    await db.commit()
    return {"status": "success", "comment_id": str(comment.id)}


# ---------------- Meeting Notes ----------------

@router.get("/projects/{project_id}/meeting-notes")
async def list_meeting_notes(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = (await db.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    role, _ = await check_project_permission(db, user, proj)
    if role.dashboard_archetype == "client":
        raise HTTPException(status_code=403, detail="Meeting notes are internal")

    notes = (
        await db.execute(
            select(MeetingNote).where(MeetingNote.project_id == proj.id).order_by(desc(MeetingNote.meeting_date))
        )
    ).scalars().all()
    links = (
        await db.execute(
            select(MeetingNoteTicket.meeting_note_id, Ticket.id, Ticket.ticket_number, Ticket.serial_no)
            .join(Ticket, Ticket.id == MeetingNoteTicket.ticket_id)
            .where(Ticket.project_id == proj.id)
        )
    ).all()
    link_map: Dict[uuid.UUID, List[Dict[str, Any]]] = {}
    for mid, tid, tnum, sno in links:
        link_map.setdefault(mid, []).append({"id": str(tid), "ticket_number": tnum, "serial_no": sno})

    return {
        "data": [
            {
                "id": str(n.id),
                "title": n.title,
                "meeting_date": n.meeting_date.isoformat(),
                "attendees": n.attendees,
                "summary": n.summary,
                "action_items": n.action_items,
                "linked_tickets": link_map.get(n.id, []),
            }
            for n in notes
        ]
    }


@router.post("/projects/{project_id}/meeting-notes", status_code=status.HTTP_201_CREATED)
async def create_meeting_note(
    project_id: uuid.UUID,
    payload: MeetingNoteCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = (await db.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    await check_project_permission(db, user, proj, "meeting:manage")

    mn = MeetingNote(
        project_id=proj.id,
        title=payload.title.strip(),
        meeting_date=payload.meeting_date or datetime.datetime.now(datetime.timezone.utc),
        attendees=payload.attendees,
        summary=payload.summary.strip(),
        action_items=payload.action_items,
        created_by_id=user.id,
    )
    db.add(mn)
    await db.flush()
    for tid in payload.ticket_ids:
        db.add(MeetingNoteTicket(meeting_note_id=mn.id, ticket_id=tid))

    await record_audit(
        db,
        actor=user,
        action="meeting_note.created",
        entity_type="meeting_note",
        entity_id=str(mn.id),
        project_id=proj.id,
        what_changed=f"Logged meeting note '{mn.title}' linked to {len(payload.ticket_ids)} tickets",
    )
    await db.commit()
    return {"status": "success", "meeting_note_id": str(mn.id)}
