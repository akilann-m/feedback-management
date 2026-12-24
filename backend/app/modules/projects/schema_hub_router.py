from __future__ import annotations
import datetime
import uuid
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import (
    check_project_permission,
    get_accessible_projects_query,
    get_current_user,
    get_effective_role_and_permissions,
)
from app.db.session import get_db
from app.models import (
    MeetingNote,
    Project,
    ProjectCategory,
    ProjectModule,
    ProjectTeam,
    Role,
    Team,
    Ticket,
    User,
    WorkflowStatus,
)

from .serializers import clean_health_summary, get_project_or_404, resolve_project_sla_minutes, serialize_status

router = APIRouter()


@router.get("/projects/{project_id}/ticket-schema")
async def get_ticket_raising_schema(
    project_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns project-exclusive modules, categories, statuses, teams, and role-tailored form rules."""
    proj = await get_project_or_404(db, project_id)
    role, perms = await check_project_permission(db, user, proj)
    form_mode = role.ticket_form_mode

    mod_stmt = select(ProjectModule).where(ProjectModule.project_id == proj.id, ProjectModule.status == "active")
    cat_stmt = select(ProjectCategory).where(ProjectCategory.project_id == proj.id, ProjectCategory.status == "active")
    if form_mode == "client":
        mod_stmt = mod_stmt.where(ProjectModule.visibility == "all")
        cat_stmt = cat_stmt.where(ProjectCategory.visibility == "all")

    mods = (await db.execute(mod_stmt.order_by(ProjectModule.sort_order.asc()))).scalars().all()
    cats = (await db.execute(cat_stmt.order_by(ProjectCategory.sort_order.asc()))).scalars().all()
    if form_mode == "developer" and any(c.visibility == "internal_only" for c in cats):
        cats = [c for c in cats if c.visibility == "internal_only" or c.name.lower() == "pain point"]

    statuses = (
        await db.execute(
            select(WorkflowStatus)
            .where(
                or_(WorkflowStatus.project_id.is_(None), WorkflowStatus.project_id == proj.id),
                WorkflowStatus.status == "active",
                WorkflowStatus.applies_to_feedback.is_(True),
            )
            .order_by(WorkflowStatus.sort_order.asc())
        )
    ).scalars().all()

    assignable_teams: List[Dict[str, str]] = []
    assignable_users: List[Dict[str, str]] = []
    if form_mode != "client":
        teams_res = (
            await db.execute(
                select(Team)
                .join(ProjectTeam, ProjectTeam.team_id == Team.id)
                .where(ProjectTeam.project_id == proj.id, Team.is_active.is_(True))
            )
        ).scalars().all()
        assignable_teams = [{"id": str(t.id), "name": t.name, "team_type": t.team_type} for t in teams_res]

        u_stmt = select(User).join(Role, User.role_id == Role.id).where(
            User.is_active.is_(True),
            Role.dashboard_archetype != "client",
        )
        u_rows = (await db.execute(u_stmt.order_by(User.name.asc()))).scalars().all()
        assignable_users = [
            {"id": str(u.id), "name": u.name, "seniority": u.seniority, "role": u.role.name}
            for u in u_rows
        ]

    return {
        "project": {
            "id": str(proj.id),
            "code": proj.code,
            "slug": proj.slug,
            "name": proj.name,
            "space_type": None if form_mode == "client" else proj.space_type,
        },
        "form_mode": form_mode,
        "permissions": sorted(list(perms)),
        "capabilities": {
            "can_set_bs_brief": "ticket:translate" in perms or form_mode in ("business_support", "admin"),
            "can_assign_owner": "ticket:assign" in perms or "ticket:assign_juniors" in perms or form_mode in ("business_support", "admin"),
            "can_mark_internal_only": form_mode != "client",
            "can_set_deadline": form_mode != "client",
            "can_set_sla": form_mode == "admin" or "project:configure" in perms or "ticket:triage" in perms,
            "can_configure_sla": form_mode == "admin" or "project:configure" in perms,
        },
        "sla_minutes": None if form_mode == "client" else resolve_project_sla_minutes(proj),
        "modules": [
            {"id": str(m.id), "name": m.name, "visibility": m.visibility, "description": m.description}
            for m in mods
        ],
        "categories": [
            {"id": str(c.id), "name": c.name, "visibility": c.visibility, "default_severity": c.default_severity}
            for c in cats
        ],
        "statuses": [serialize_status(s) for s in statuses],
        "severities": ["critical", "high", "medium", "low"],
        "assignable_teams": assignable_teams,
        "assignable_users": assignable_users,
    }


@router.get("/dashboards/business-support")
async def get_business_support_hub(
    space_type: Optional[str] = Query(None, pattern="^(internal|external)$"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Cross-project status, blocked tickets, and dev team workload for Business Support & Admins."""
    role, perms = await get_effective_role_and_permissions(db, user)
    if role.dashboard_archetype == "client":
        raise HTTPException(status_code=403, detail="Not authorized for Business Support Hub")

    proj_stmt = await get_accessible_projects_query(db, user)
    if space_type:
        proj_stmt = proj_stmt.where(Project.space_type == space_type)
    projects = (await db.execute(proj_stmt.order_by(Project.project_flag.asc(), Project.space_type.asc(), Project.name.asc()))).scalars().all()
    proj_ids = [p.id for p in projects]

    summary_cards = []
    if proj_ids:
        tickets = (
            await db.execute(
                select(Ticket, WorkflowStatus)
                .join(WorkflowStatus, Ticket.status_id == WorkflowStatus.id)
                .where(Ticket.project_id.in_(proj_ids), Ticket.is_deleted.is_(False))
            )
        ).all()

        meetings = (
            await db.execute(
                select(MeetingNote).where(MeetingNote.project_id.in_(proj_ids)).order_by(MeetingNote.meeting_date.desc())
            )
        ).scalars().all()

        teams_by_proj: Dict[uuid.UUID, List[str]] = {pid: [] for pid in proj_ids}
        for pid, tname in (
            await db.execute(
                select(ProjectTeam.project_id, Team.name)
                .join(Team, Team.id == ProjectTeam.team_id)
                .where(ProjectTeam.project_id.in_(proj_ids))
            )
        ).all():
            teams_by_proj[pid].append(tname)

        now = datetime.datetime.now(datetime.timezone.utc)
        for p in projects:
            p_tickets = [(t, ws) for t, ws in tickets if t.project_id == p.id]
            open_cnt = sum(1 for _, ws in p_tickets if not ws.is_closed)
            closed_cnt = sum(1 for _, ws in p_tickets if ws.is_closed)
            blocked_cnt = sum(1 for t, ws in p_tickets if not ws.is_closed and t.is_blocked)
            breached_cnt = sum(
                1 for t, ws in p_tickets if not ws.is_closed and t.sla_due_at is not None and t.sla_due_at <= now
            )
            needs_translation = sum(1 for t, ws in p_tickets if not ws.is_closed and not t.bs_translated_brief and t.raised_by_perspective == "client")
            p_meetings = [m for m in meetings if m.project_id == p.id][:2]

            summary_cards.append({
                "id": str(p.id),
                "project_flag": p.project_flag,
                "code": p.code,
                "slug": p.slug,
                "name": p.name,
                "space_type": p.space_type,
                "client_org_name": p.client_org_name,
                "status": p.status,
                "health_summary": clean_health_summary(p.health_summary),
                "teams": teams_by_proj[p.id],
                "metrics": {
                    "total": len(p_tickets),
                    "open": open_cnt,
                    "closed": closed_cnt,
                    "blocked": blocked_cnt,
                    "sla_breached": breached_cnt,
                    "needs_translation": needs_translation,
                },
                "recent_meetings": [
                    {"id": str(m.id), "title": m.title, "meeting_date": m.meeting_date.isoformat()}
                    for m in p_meetings
                ],
            })

    return {"projects": summary_cards, "viewer_archetype": role.dashboard_archetype, "permissions": sorted(list(perms))}
