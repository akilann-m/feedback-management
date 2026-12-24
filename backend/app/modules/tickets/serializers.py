from __future__ import annotations
import datetime
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_accessible_projects_query, get_effective_role_and_permissions
from app.models import (
    EmailRoutingRule,
    Project,
    ProjectCategory,
    ProjectModule,
    Ticket,
    User,
    WorkflowStatus,
)


async def build_filtered_ticket_stmt(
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
    sla_breached: Optional[bool] = None,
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
    if sla_breached is True and role.dashboard_archetype != "client":
        stmt = stmt.where(
            Ticket.sla_due_at.is_not(None),
            Ticket.sla_due_at <= func.now(),
            WorkflowStatus.is_closed.is_(False),
        )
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


def serialize_sla_state(t: Ticket, is_closed: bool, is_client: bool) -> Optional[Dict[str, Any]]:
    if is_client:
        return None
    if t.sla_due_at is None:
        return {"enabled": False, "is_breached": False, "status": "none"}

    now = datetime.datetime.now(datetime.timezone.utc)
    due = t.sla_due_at if t.sla_due_at.tzinfo else t.sla_due_at.replace(tzinfo=datetime.timezone.utc)
    remaining_seconds = int((due - now).total_seconds())
    if is_closed:
        closed_late = t.sla_breached_at is not None or (
            t.status_changed_at is not None
            and (t.status_changed_at if t.status_changed_at.tzinfo else t.status_changed_at.replace(tzinfo=datetime.timezone.utc)) > due
        )
        return {
            "enabled": True,
            "minutes": t.sla_minutes,
            "due_at": due.isoformat(),
            "breached_at": t.sla_breached_at.isoformat() if t.sla_breached_at else None,
            "is_breached": closed_late,
            "status": "closed_breached" if closed_late else "met",
            "remaining_seconds": remaining_seconds,
        }

    breached = remaining_seconds <= 0
    return {
        "enabled": True,
        "minutes": t.sla_minutes,
        "due_at": due.isoformat(),
        "breached_at": t.sla_breached_at.isoformat() if t.sla_breached_at else None,
        "is_breached": breached,
        "status": "breached" if breached else "active",
        "remaining_seconds": remaining_seconds,
    }


async def serialize_ticket_row(
    db: AsyncSession,
    row,
    archetype: str,
    routing_map: Dict[tuple[uuid.UUID, Optional[uuid.UUID]], EmailRoutingRule],
    att_map: Dict[uuid.UUID, List[Dict[str, Any]]],
) -> Dict[str, Any]:
    t, p, mod, cat, ws, owner = row
    is_client = archetype == "client"
    rule = routing_map.get((t.project_id, t.module_id)) or routing_map.get((t.project_id, None))

    aging_mins = t.aging_minutes
    if ws.is_aging and not ws.is_closed:
        delta = datetime.datetime.now(datetime.timezone.utc) - t.status_changed_at
        aging_mins += max(0, int(delta.total_seconds() // 60))

    return {
        "id": str(t.id),
        "serial_no": t.serial_no,
        "ticket_number": t.ticket_number,
        "ticket_token": t.ticket_token,
        "project": {
            "id": str(p.id),
            "code": p.code,
            "name": p.name,
            "space_type": None if is_client else p.space_type,
        },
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
        "sla": serialize_sla_state(t, ws.is_closed, is_client),
        "aging_minutes": aging_mins,
        "created_at": t.created_at.isoformat(),
        "updated_at": t.updated_at.isoformat(),
    }
