from __future__ import annotations
import datetime
import uuid
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import (
    assert_hierarchy_authority,
    check_project_permission,
    get_accessible_projects_query,
    get_current_user,
    get_effective_role_and_permissions,
    require_permission,
)
from app.db.session import get_db
from app.models import (
    MeetingNote,
    Project,
    ProjectCategory,
    ProjectMembership,
    ProjectModule,
    ProjectTeam,
    Role,
    Team,
    TeamMembership,
    Ticket,
    User,
    WorkflowStatus,
)
from app.services.audit_service import record_audit
from app.services.project_flag_service import sync_project_flag_sequence, sync_project_flags

from .schemas import AssignMemberPayload, AssignTeamPayload, ProjectCreate, ProjectUpdate
from .serializers import (
    clean_health_summary,
    generate_unique_project_slug,
    get_project_or_404,
    resolve_project_sla_minutes,
    sanitize_sla_minutes,
)

router = APIRouter()


@router.get("/projects")
async def list_projects(
    space_type: Optional[str] = Query(None, pattern="^(internal|external)$"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = await get_accessible_projects_query(db, user)
    if space_type:
        stmt = stmt.where(Project.space_type == space_type)
    stmt = stmt.order_by(Project.project_flag.asc(), Project.space_type.asc(), Project.name.asc())
    projects = (await db.execute(stmt)).scalars().all()

    proj_ids = [p.id for p in projects]
    stats: Dict[uuid.UUID, Dict[str, int]] = {
        pid: {"total": 0, "open": 0, "blocked": 0, "closed": 0, "sla_breached": 0} for pid in proj_ids
    }
    role, _ = await get_effective_role_and_permissions(db, user)
    now = datetime.datetime.now(datetime.timezone.utc)
    if proj_ids:
        t_rows = (
            await db.execute(
                select(Ticket.project_id, Ticket.is_blocked, Ticket.is_client_visible, Ticket.sla_due_at, WorkflowStatus.is_closed)
                .join(WorkflowStatus, Ticket.status_id == WorkflowStatus.id)
                .where(Ticket.project_id.in_(proj_ids), Ticket.is_deleted.is_(False))
            )
        ).all()
        for pid, is_blocked, is_client_vis, sla_due_at, is_closed in t_rows:
            if role.dashboard_archetype == "client" and not is_client_vis:
                continue
            stats[pid]["total"] += 1
            if is_closed:
                stats[pid]["closed"] += 1
            else:
                stats[pid]["open"] += 1
                if is_blocked:
                    stats[pid]["blocked"] += 1
                if role.dashboard_archetype != "client" and sla_due_at and sla_due_at <= now:
                    stats[pid]["sla_breached"] += 1

    team_map: Dict[uuid.UUID, List[Dict[str, str]]] = {pid: [] for pid in proj_ids}
    if proj_ids:
        pt_rows = (
            await db.execute(
                select(ProjectTeam.project_id, Team.id, Team.name, Team.team_type)
                .join(Team, Team.id == ProjectTeam.team_id)
                .where(ProjectTeam.project_id.in_(proj_ids))
            )
        ).all()
        for pid, tid, tname, ttype in pt_rows:
            team_map[pid].append({"id": str(tid), "name": tname, "team_type": ttype})

    is_client_viewer = role.dashboard_archetype == "client"
    return {
        "data": [
            {
                "id": str(p.id),
                "project_flag": p.project_flag,
                "code": p.code,
                "slug": p.slug,
                "name": p.name,
                "space_type": None if is_client_viewer else p.space_type,
                "client_org_name": p.client_org_name,
                "description": p.description,
                "status": p.status,
                "health_summary": clean_health_summary(p.health_summary),
                "custom_settings": p.custom_settings,
                "sla_minutes": None if is_client_viewer else resolve_project_sla_minutes(p),
                "stats": stats[p.id],
                "teams": team_map[p.id],
            }
            for p in projects
        ]
    }


@router.post("/projects", status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    actor: User = Depends(require_permission("project:create")),
    db: AsyncSession = Depends(get_db),
):
    clean_code = payload.code.strip().upper()
    dup = await db.execute(select(Project).where(Project.code == clean_code))
    if dup.scalar_one_or_none():
        raise HTTPException(status_code=400, detail=f"Project code '{clean_code}' already exists")

    if payload.project_flag is not None:
        dup_flag = (
            await db.execute(select(Project.id).where(Project.project_flag == payload.project_flag))
        ).scalar_one_or_none()
        if dup_flag:
            raise HTTPException(status_code=400, detail=f"Project flag '{payload.project_flag}' is already in use")

    proj_kwargs: Dict[str, object] = {}
    if payload.project_flag is not None:
        proj_kwargs["project_flag"] = payload.project_flag

    proj = Project(
        code=clean_code,
        slug=await generate_unique_project_slug(db, payload.name),
        name=payload.name.strip(),
        space_type=payload.space_type,
        client_org_name=payload.client_org_name if payload.space_type == "external" else None,
        description=payload.description,
        health_summary=payload.health_summary.strip() if payload.health_summary else None,
        custom_settings={
            "enable_rtm": False,
            "sla_minutes": sanitize_sla_minutes(payload.sla_minutes),
        },
        created_by_id=actor.id,
        **proj_kwargs,
    )
    db.add(proj)
    await db.flush()
    if payload.project_flag is not None:
        await sync_project_flag_sequence(db)

    for tid in payload.team_ids:
        db.add(ProjectTeam(project_id=proj.id, team_id=tid, assigned_by_id=actor.id))
    if payload.team_ids:
        await sync_project_flags(db)

    for idx, mod_name in enumerate(payload.initial_modules, start=1):
        if mod_name.strip():
            db.add(ProjectModule(project_id=proj.id, name=mod_name.strip(), sort_order=idx))

    cats = payload.initial_categories or ["Bug Report", "Pain Point", "Enhancement"]
    for idx, cat_name in enumerate(cats, start=1):
        if cat_name.strip():
            db.add(ProjectCategory(project_id=proj.id, name=cat_name.strip(), sort_order=idx))

    await record_audit(
        db,
        actor=actor,
        action="project.created",
        entity_type="project",
        entity_id=str(proj.id),
        project_id=proj.id,
        what_changed=f"Created {proj.space_type} project '{proj.name}' ({proj.code}, flag={proj.project_flag})",
    )
    await db.commit()
    return {
        "status": "success",
        "project": {
            "id": str(proj.id),
            "project_flag": proj.project_flag,
            "code": proj.code,
            "slug": proj.slug,
            "name": proj.name,
        },
    }


@router.get("/projects/{project_id}")
async def get_project(
    project_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    role, perms = await check_project_permission(db, user, proj)
    is_client_viewer = role.dashboard_archetype == "client"

    now = datetime.datetime.now(datetime.timezone.utc)
    t_rows = (
        await db.execute(
            select(Ticket.is_blocked, Ticket.is_client_visible, Ticket.bs_translated_brief, Ticket.raised_by_perspective, Ticket.sla_due_at, WorkflowStatus.is_closed)
            .join(WorkflowStatus, Ticket.status_id == WorkflowStatus.id)
            .where(Ticket.project_id == proj.id, Ticket.is_deleted.is_(False))
        )
    ).all()
    p_stats = {"total": 0, "open": 0, "blocked": 0, "closed": 0, "needs_translation": 0, "sla_breached": 0}
    for is_blocked, is_client_vis, bs_brief, persp, sla_due_at, is_closed in t_rows:
        if is_client_viewer and not is_client_vis:
            continue
        p_stats["total"] += 1
        if is_closed:
            p_stats["closed"] += 1
        else:
            p_stats["open"] += 1
            if is_blocked:
                p_stats["blocked"] += 1
            if not bs_brief and persp == "client":
                p_stats["needs_translation"] += 1
            if not is_client_viewer and sla_due_at and sla_due_at <= now:
                p_stats["sla_breached"] += 1

    pt_rows = (
        await db.execute(
            select(Team.id, Team.name, Team.team_type)
            .join(ProjectTeam, ProjectTeam.team_id == Team.id)
            .where(ProjectTeam.project_id == proj.id)
        )
    ).all()

    recent_meetings = []
    if not is_client_viewer:
        m_rows = (
            await db.execute(
                select(MeetingNote)
                .where(MeetingNote.project_id == proj.id)
                .order_by(MeetingNote.meeting_date.desc())
                .limit(5)
            )
        ).scalars().all()
        recent_meetings = [
            {
                "id": str(m.id),
                "title": m.title,
                "meeting_date": m.meeting_date.isoformat(),
                "summary": m.summary,
                "attendees": m.attendees,
            }
            for m in m_rows
        ]

    return {
        "project": {
            "id": str(proj.id),
            "project_flag": proj.project_flag,
            "code": proj.code,
            "slug": proj.slug,
            "name": proj.name,
            "space_type": None if is_client_viewer else proj.space_type,
            "client_org_name": proj.client_org_name,
            "description": proj.description,
            "status": proj.status,
            "health_summary": clean_health_summary(proj.health_summary),
            "custom_settings": proj.custom_settings,
            "sla_minutes": None if is_client_viewer else resolve_project_sla_minutes(proj),
            "stats": p_stats,
            "teams": [{"id": str(tid), "name": tname, "team_type": ttype} for tid, tname, ttype in pt_rows],
            "recent_meetings": recent_meetings,
            "effective_role": role.slug,
            "effective_permissions": sorted(list(perms)),
        }
    }


@router.patch("/projects/{project_id}")
async def update_project(
    project_id: str,
    payload: ProjectUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "project:configure")

    if payload.name is not None:
        proj.name = payload.name.strip()
        proj.slug = await generate_unique_project_slug(db, proj.name, exclude_project_id=proj.id)
    if payload.client_org_name is not None:
        proj.client_org_name = payload.client_org_name
    if payload.description is not None:
        proj.description = payload.description
    if payload.status is not None:
        proj.status = payload.status
    if payload.health_summary is not None:
        proj.health_summary = payload.health_summary
    if payload.project_flag is not None and payload.project_flag != proj.project_flag:
        dup_flag = (
            await db.execute(
                select(Project.id).where(Project.project_flag == payload.project_flag, Project.id != proj.id)
            )
        ).scalar_one_or_none()
        if dup_flag:
            raise HTTPException(status_code=400, detail=f"Project flag '{payload.project_flag}' is already in use")
        proj.project_flag = payload.project_flag
        await db.flush()
        await sync_project_flag_sequence(db)
        await sync_project_flags(db)
    if payload.custom_settings is not None:
        merged = dict(proj.custom_settings or {})
        merged.update(payload.custom_settings)
        proj.custom_settings = merged
    if payload.sla_minutes is not None:
        merged = dict(proj.custom_settings or {})
        merged["sla_minutes"] = sanitize_sla_minutes(payload.sla_minutes, resolve_project_sla_minutes(proj))
        proj.custom_settings = merged

    await record_audit(
        db,
        actor=user,
        action="project.updated",
        entity_type="project",
        entity_id=str(proj.id),
        project_id=proj.id,
        what_changed=f"Updated project '{proj.name}' settings/health summary",
    )
    await db.commit()
    return {
        "status": "success",
        "project": {
            "id": str(proj.id),
            "project_flag": proj.project_flag,
            "code": proj.code,
            "slug": proj.slug,
            "name": proj.name,
        },
    }


@router.delete("/projects/{project_id}")
async def delete_project(
    project_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "project:configure")

    pname = proj.name
    pcode = proj.code
    # Remove project tickets first so WorkflowStatus FK RESTRICT does not block project-scoped statuses
    await db.execute(delete(Ticket).where(Ticket.project_id == proj.id))
    await record_audit(
        db,
        actor=user,
        action="project.deleted",
        entity_type="project",
        entity_id=str(proj.id),
        what_changed=f"Deleted project '{pname}' ({pcode})",
    )
    await db.delete(proj)
    await sync_project_flags(db)
    await db.commit()
    return {"status": "success"}


@router.post("/projects/{project_id}/teams")
async def assign_team_to_project(
    project_id: uuid.UUID,
    payload: AssignTeamPayload,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "project:assign_members")

    t_res = await db.execute(select(Team).where(Team.id == payload.team_id))
    team = t_res.scalar_one_or_none()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    dup = await db.execute(
        select(ProjectTeam).where(ProjectTeam.project_id == proj.id, ProjectTeam.team_id == team.id)
    )
    if not dup.scalar_one_or_none():
        db.add(ProjectTeam(project_id=proj.id, team_id=team.id, assigned_by_id=user.id))
        await sync_project_flags(db)
        await record_audit(
            db,
            actor=user,
            action="project.team_assigned",
            entity_type="project",
            entity_id=str(proj.id),
            project_id=proj.id,
            what_changed=f"Assigned team '{team.name}' to project '{proj.name}'",
        )
        await db.commit()
    return {"status": "success"}


@router.delete("/projects/{project_id}/teams/{team_id}")
async def remove_team_from_project(
    project_id: uuid.UUID,
    team_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "project:assign_members")

    res = await db.execute(
        select(ProjectTeam).where(ProjectTeam.project_id == proj.id, ProjectTeam.team_id == team_id)
    )
    pt = res.scalar_one_or_none()
    if pt:
        await db.delete(pt)
        await sync_project_flags(db)
        await record_audit(
            db,
            actor=user,
            action="project.team_unassigned",
            entity_type="project",
            entity_id=str(proj.id),
            project_id=proj.id,
            what_changed=f"Removed team {team_id} from project '{proj.name}'",
        )
        await db.commit()
    return {"status": "success"}


@router.get("/projects/{project_id}/members")
async def list_project_members(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj)

    mem_rows = (
        await db.execute(
            select(ProjectMembership, User, Role)
            .join(User, User.id == ProjectMembership.user_id)
            .join(Role, Role.id == User.role_id)
            .where(ProjectMembership.project_id == proj.id)
        )
    ).all()

    team_rows = (
        await db.execute(
            select(Team, User, Role)
            .join(ProjectTeam, ProjectTeam.team_id == Team.id)
            .join(TeamMembership, TeamMembership.team_id == Team.id)
            .join(User, User.id == TeamMembership.user_id)
            .join(Role, Role.id == User.role_id)
            .where(ProjectTeam.project_id == proj.id, User.is_active.is_(True))
        )
    ).all()

    override_ids = {pm.project_role_id for pm, _, _ in mem_rows if pm.project_role_id}
    override_names: Dict[uuid.UUID, str] = {}
    if override_ids:
        for r in (await db.execute(select(Role).where(Role.id.in_(override_ids)))).scalars().all():
            override_names[r.id] = r.name

    return {
        "direct_members": [
            {
                "user_id": str(u.id),
                "name": u.name,
                "email": u.email,
                "initials": u.initials,
                "seniority": u.seniority,
                "global_role": r.name,
                "archetype": r.dashboard_archetype,
                "project_role_id": str(pm.project_role_id) if pm.project_role_id else None,
                "project_role_name": override_names.get(pm.project_role_id) if pm.project_role_id else None,
            }
            for pm, u, r in mem_rows
        ],
        "team_members": [
            {
                "team_id": str(t.id),
                "team_name": t.name,
                "user_id": str(u.id),
                "name": u.name,
                "email": u.email,
                "initials": u.initials,
                "seniority": u.seniority,
                "global_role": r.name,
                "archetype": r.dashboard_archetype,
            }
            for t, u, r in team_rows
        ],
    }


@router.post("/projects/{project_id}/members")
async def assign_member_to_project(
    project_id: uuid.UUID,
    payload: AssignMemberPayload,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "project:assign_members")

    u_res = await db.execute(select(User).where(User.id == payload.user_id))
    target = u_res.scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Target user not found")

    if target.role.dashboard_archetype == "client" and proj.space_type != "external":
        raise HTTPException(
            status_code=400,
            detail="Client accounts cannot be assigned to internal space projects",
        )

    assert_hierarchy_authority(user, target.role.hierarchy_rank, target)

    existing = (
        await db.execute(
            select(ProjectMembership).where(
                ProjectMembership.project_id == proj.id,
                ProjectMembership.user_id == target.id,
            )
        )
    ).scalar_one_or_none()

    if existing:
        existing.project_role_id = payload.project_role_id
        existing.assigned_by_id = user.id
    else:
        db.add(
            ProjectMembership(
                project_id=proj.id,
                user_id=target.id,
                project_role_id=payload.project_role_id,
                assigned_by_id=user.id,
            )
        )

    await sync_project_flags(db)
    await record_audit(
        db,
        actor=user,
        action="project.member_assigned",
        entity_type="project",
        entity_id=str(proj.id),
        project_id=proj.id,
        what_changed=f"Assigned {target.name} ({target.role.name}) to '{proj.name}'",
    )
    await db.commit()
    return {"status": "success"}


@router.delete("/projects/{project_id}/members/{user_id}")
async def remove_member_from_project(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "project:assign_members")

    existing = (
        await db.execute(
            select(ProjectMembership).where(
                ProjectMembership.project_id == proj.id,
                ProjectMembership.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if existing:
        await db.delete(existing)
        await sync_project_flags(db)
        await record_audit(
            db,
            actor=user,
            action="project.member_unassigned",
            entity_type="project",
            entity_id=str(proj.id),
            project_id=proj.id,
            what_changed=f"Unassigned user {user_id} from '{proj.name}'",
        )
        await db.commit()
    return {"status": "success"}
