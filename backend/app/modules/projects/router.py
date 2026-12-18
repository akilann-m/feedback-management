from __future__ import annotations
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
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

router = APIRouter(tags=["Spaces, Projects, Taxonomies & Statuses"])


class ProjectCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=20)
    name: str = Field(..., min_length=2, max_length=140)
    space_type: str = Field("external", pattern="^(internal|external)$")
    client_org_name: Optional[str] = None
    description: Optional[str] = None
    health_summary: Optional[str] = None
    team_ids: List[uuid.UUID] = Field(default_factory=list)
    initial_modules: List[str] = Field(default_factory=list)
    initial_categories: List[str] = Field(default_factory=list)


class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    client_org_name: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = Field(None, pattern="^(active|at_risk|on_hold|completed|archived)$")
    health_summary: Optional[str] = None
    custom_settings: Optional[Dict[str, Any]] = None


class AssignMemberPayload(BaseModel):
    user_id: uuid.UUID
    project_role_id: Optional[uuid.UUID] = None


class AssignTeamPayload(BaseModel):
    team_id: uuid.UUID


class ModuleCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = None
    visibility: str = Field("all", pattern="^(all|internal_only)$")
    default_team_id: Optional[uuid.UUID] = None
    default_assignee_id: Optional[uuid.UUID] = None
    sort_order: int = 1


class ModuleUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    visibility: Optional[str] = Field(None, pattern="^(all|internal_only)$")
    default_team_id: Optional[uuid.UUID] = None
    default_assignee_id: Optional[uuid.UUID] = None
    sort_order: Optional[int] = None
    status: Optional[str] = Field(None, pattern="^(active|archived)$")


class CategoryCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = None
    visibility: str = Field("all", pattern="^(all|internal_only)$")
    default_severity: str = Field("medium", pattern="^(critical|high|medium|low)$")
    sort_order: int = 1


class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    visibility: Optional[str] = Field(None, pattern="^(all|internal_only)$")
    default_severity: Optional[str] = Field(None, pattern="^(critical|high|medium|low)$")
    sort_order: Optional[int] = None
    status: Optional[str] = Field(None, pattern="^(active|archived)$")


class StatusCreate(BaseModel):
    project_id: Optional[uuid.UUID] = None
    name: str = Field(..., min_length=2, max_length=80)
    description: Optional[str] = None
    client_label: str = "In Progress"
    is_closed: bool = False
    is_aging: bool = True
    requires_deadline: bool = False
    requires_remarks: bool = False
    applies_to_feedback: bool = True
    auto_close_hours: Optional[int] = Field(None, ge=1, le=720)
    auto_target_status_name: Optional[str] = None
    sort_order: int = 10


class StatusUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    client_label: Optional[str] = None
    is_closed: Optional[bool] = None
    is_aging: Optional[bool] = None
    requires_deadline: Optional[bool] = None
    requires_remarks: Optional[bool] = None
    applies_to_feedback: Optional[bool] = None
    auto_close_hours: Optional[int] = None
    auto_target_status_name: Optional[str] = None
    sort_order: Optional[int] = None
    status: Optional[str] = Field(None, pattern="^(active|archived)$")


async def _get_project_or_404(db: AsyncSession, project_id: uuid.UUID) -> Project:
    res = await db.execute(select(Project).where(Project.id == project_id))
    proj = res.scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    return proj


@router.get("/projects")
async def list_projects(
    space_type: Optional[str] = Query(None, pattern="^(internal|external)$"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = await get_accessible_projects_query(db, user)
    if space_type:
        stmt = stmt.where(Project.space_type == space_type)
    stmt = stmt.order_by(Project.space_type.asc(), Project.name.asc())
    projects = (await db.execute(stmt)).scalars().all()

    # Aggregate ticket stats & assigned teams
    proj_ids = [p.id for p in projects]
    stats: Dict[uuid.UUID, Dict[str, int]] = {
        pid: {"total": 0, "open": 0, "blocked": 0, "closed": 0} for pid in proj_ids
    }
    if proj_ids:
        t_rows = (
            await db.execute(
                select(Ticket.project_id, Ticket.is_blocked, Ticket.is_client_visible, WorkflowStatus.is_closed)
                .join(WorkflowStatus, Ticket.status_id == WorkflowStatus.id)
                .where(Ticket.project_id.in_(proj_ids), Ticket.is_deleted.is_(False))
            )
        ).all()
        role, _ = await get_effective_role_and_permissions(db, user)
        for pid, is_blocked, is_client_vis, is_closed in t_rows:
            if role.dashboard_archetype == "client" and not is_client_vis:
                continue
            stats[pid]["total"] += 1
            if is_closed:
                stats[pid]["closed"] += 1
            else:
                stats[pid]["open"] += 1
                if is_blocked:
                    stats[pid]["blocked"] += 1

    # Load teams per project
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

    return {
        "data": [
            {
                "id": str(p.id),
                "code": p.code,
                "name": p.name,
                "space_type": p.space_type,
                "client_org_name": p.client_org_name,
                "description": p.description,
                "status": p.status,
                "health_summary": p.health_summary,
                "custom_settings": p.custom_settings,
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

    proj = Project(
        code=clean_code,
        name=payload.name.strip(),
        space_type=payload.space_type,
        client_org_name=payload.client_org_name if payload.space_type == "external" else None,
        description=payload.description,
        health_summary=payload.health_summary or "Project initialized and ready for triage.",
        custom_settings={"enable_rtm": False},
        created_by_id=actor.id,
    )
    db.add(proj)
    await db.flush()

    for tid in payload.team_ids:
        db.add(ProjectTeam(project_id=proj.id, team_id=tid, assigned_by_id=actor.id))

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
        what_changed=f"Created {proj.space_type} project '{proj.name}' ({proj.code})",
    )
    await db.commit()
    return {"status": "success", "project": {"id": str(proj.id), "code": proj.code, "name": proj.name}}


@router.get("/projects/{project_id}")
async def get_project(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await _get_project_or_404(db, project_id)
    role, perms = await check_project_permission(db, user, proj)
    return {
        "project": {
            "id": str(proj.id),
            "code": proj.code,
            "name": proj.name,
            "space_type": proj.space_type,
            "client_org_name": proj.client_org_name,
            "description": proj.description,
            "status": proj.status,
            "health_summary": proj.health_summary,
            "custom_settings": proj.custom_settings,
            "effective_role": role.slug,
            "effective_permissions": sorted(list(perms)),
        }
    }


@router.patch("/projects/{project_id}")
async def update_project(
    project_id: uuid.UUID,
    payload: ProjectUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await _get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "project:configure")

    if payload.name is not None:
        proj.name = payload.name.strip()
    if payload.client_org_name is not None:
        proj.client_org_name = payload.client_org_name
    if payload.description is not None:
        proj.description = payload.description
    if payload.status is not None:
        proj.status = payload.status
    if payload.health_summary is not None:
        proj.health_summary = payload.health_summary
    if payload.custom_settings is not None:
        merged = dict(proj.custom_settings or {})
        merged.update(payload.custom_settings)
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
    return {"status": "success"}


# ---------------- Project Teams & Hierarchical Member Assignments ----------------

@router.post("/projects/{project_id}/teams")
async def assign_team_to_project(
    project_id: uuid.UUID,
    payload: AssignTeamPayload,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await _get_project_or_404(db, project_id)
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
    proj = await _get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "project:assign_members")

    res = await db.execute(
        select(ProjectTeam).where(ProjectTeam.project_id == proj.id, ProjectTeam.team_id == team_id)
    )
    pt = res.scalar_one_or_none()
    if pt:
        await db.delete(pt)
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
    proj = await _get_project_or_404(db, project_id)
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
    proj = await _get_project_or_404(db, project_id)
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
    proj = await _get_project_or_404(db, project_id)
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


# ---------------- Exclusive Per-Project Modules & Categories ----------------

@router.get("/projects/{project_id}/modules")
async def list_project_modules(
    project_id: uuid.UUID,
    include_archived: bool = Query(False),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await _get_project_or_404(db, project_id)
    role, _ = await check_project_permission(db, user, proj)

    stmt = select(ProjectModule).where(ProjectModule.project_id == proj.id)
    if not include_archived:
        stmt = stmt.where(ProjectModule.status == "active")
    if role.dashboard_archetype == "client":
        stmt = stmt.where(ProjectModule.visibility == "all")
    stmt = stmt.order_by(ProjectModule.sort_order.asc(), ProjectModule.name.asc())
    mods = (await db.execute(stmt)).scalars().all()
    return {
        "data": [
            {
                "id": str(m.id),
                "project_id": str(m.project_id),
                "name": m.name,
                "description": m.description,
                "visibility": m.visibility,
                "default_team_id": str(m.default_team_id) if m.default_team_id else None,
                "default_assignee_id": str(m.default_assignee_id) if m.default_assignee_id else None,
                "sort_order": m.sort_order,
                "status": m.status,
                "created_at": m.created_at.isoformat(),
            }
            for m in mods
        ]
    }


@router.post("/projects/{project_id}/modules", status_code=status.HTTP_201_CREATED)
async def create_project_module(
    project_id: uuid.UUID,
    payload: ModuleCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await _get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "taxonomy:manage")

    dup = (
        await db.execute(
            select(ProjectModule).where(
                ProjectModule.project_id == proj.id,
                ProjectModule.name == payload.name.strip(),
            )
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=400, detail=f"Module '{payload.name}' already exists in this project")

    mod = ProjectModule(
        project_id=proj.id,
        name=payload.name.strip(),
        description=payload.description,
        visibility=payload.visibility,
        default_team_id=payload.default_team_id,
        default_assignee_id=payload.default_assignee_id,
        sort_order=payload.sort_order,
    )
    db.add(mod)
    await db.flush()
    await record_audit(
        db,
        actor=user,
        action="module.created",
        entity_type="project_module",
        entity_id=str(mod.id),
        project_id=proj.id,
        module_name=mod.name,
        what_changed=f"Added exclusive module '{mod.name}' to '{proj.name}'",
    )
    await db.commit()
    return {"status": "success", "module_id": str(mod.id)}


@router.patch("/projects/{project_id}/modules/{module_id}")
async def update_project_module(
    project_id: uuid.UUID,
    module_id: uuid.UUID,
    payload: ModuleUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await _get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "taxonomy:manage")

    mod = (
        await db.execute(
            select(ProjectModule).where(ProjectModule.id == module_id, ProjectModule.project_id == proj.id)
        )
    ).scalar_one_or_none()
    if not mod:
        raise HTTPException(status_code=404, detail="Module not found")

    if payload.name is not None:
        mod.name = payload.name.strip()
    if payload.description is not None:
        mod.description = payload.description
    if payload.visibility is not None:
        mod.visibility = payload.visibility
    if payload.default_team_id is not None:
        mod.default_team_id = payload.default_team_id
    if payload.default_assignee_id is not None:
        mod.default_assignee_id = payload.default_assignee_id
    if payload.sort_order is not None:
        mod.sort_order = payload.sort_order
    if payload.status is not None:
        mod.status = payload.status

    await record_audit(
        db,
        actor=user,
        action="module.updated",
        entity_type="project_module",
        entity_id=str(mod.id),
        project_id=proj.id,
        module_name=mod.name,
        what_changed=f"Updated module '{mod.name}' ({mod.status})",
    )
    await db.commit()
    return {"status": "success"}


@router.get("/projects/{project_id}/categories")
async def list_project_categories(
    project_id: uuid.UUID,
    include_archived: bool = Query(False),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await _get_project_or_404(db, project_id)
    role, _ = await check_project_permission(db, user, proj)

    stmt = select(ProjectCategory).where(ProjectCategory.project_id == proj.id)
    if not include_archived:
        stmt = stmt.where(ProjectCategory.status == "active")
    if role.dashboard_archetype == "client":
        stmt = stmt.where(ProjectCategory.visibility == "all")
    stmt = stmt.order_by(ProjectCategory.sort_order.asc(), ProjectCategory.name.asc())
    cats = (await db.execute(stmt)).scalars().all()
    return {
        "data": [
            {
                "id": str(c.id),
                "project_id": str(c.project_id),
                "name": c.name,
                "description": c.description,
                "visibility": c.visibility,
                "default_severity": c.default_severity,
                "sort_order": c.sort_order,
                "status": c.status,
                "created_at": c.created_at.isoformat(),
            }
            for c in cats
        ]
    }


@router.post("/projects/{project_id}/categories", status_code=status.HTTP_201_CREATED)
async def create_project_category(
    project_id: uuid.UUID,
    payload: CategoryCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await _get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "taxonomy:manage")

    dup = (
        await db.execute(
            select(ProjectCategory).where(
                ProjectCategory.project_id == proj.id,
                ProjectCategory.name == payload.name.strip(),
            )
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=400, detail=f"Category '{payload.name}' already exists in this project")

    cat = ProjectCategory(
        project_id=proj.id,
        name=payload.name.strip(),
        description=payload.description,
        visibility=payload.visibility,
        default_severity=payload.default_severity,
        sort_order=payload.sort_order,
    )
    db.add(cat)
    await db.flush()
    await record_audit(
        db,
        actor=user,
        action="category.created",
        entity_type="project_category",
        entity_id=str(cat.id),
        project_id=proj.id,
        what_changed=f"Added exclusive category '{cat.name}' to '{proj.name}'",
    )
    await db.commit()
    return {"status": "success", "category_id": str(cat.id)}


@router.patch("/projects/{project_id}/categories/{category_id}")
async def update_project_category(
    project_id: uuid.UUID,
    category_id: uuid.UUID,
    payload: CategoryUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await _get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "taxonomy:manage")

    cat = (
        await db.execute(
            select(ProjectCategory).where(ProjectCategory.id == category_id, ProjectCategory.project_id == proj.id)
        )
    ).scalar_one_or_none()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")

    if payload.name is not None:
        cat.name = payload.name.strip()
    if payload.description is not None:
        cat.description = payload.description
    if payload.visibility is not None:
        cat.visibility = payload.visibility
    if payload.default_severity is not None:
        cat.default_severity = payload.default_severity
    if payload.sort_order is not None:
        cat.sort_order = payload.sort_order
    if payload.status is not None:
        cat.status = payload.status

    await db.commit()
    return {"status": "success"}


# ---------------- Dynamic Workflow Statuses ----------------

def _serialize_status(s: WorkflowStatus) -> Dict[str, Any]:
    return {
        "id": str(s.id),
        "project_id": str(s.project_id) if s.project_id else None,
        "name": s.name,
        "description": s.description,
        "client_label": s.client_label,
        "is_closed": s.is_closed,
        "is_aging": s.is_aging,
        "requires_deadline": s.requires_deadline,
        "requires_remarks": s.requires_remarks,
        "applies_to_feedback": s.applies_to_feedback,
        "auto_close_hours": s.auto_close_hours,
        "auto_target_status_name": s.auto_target_status_name,
        "sort_order": s.sort_order,
        "status": s.status,
        "created_at": s.created_at.isoformat(),
    }


@router.get("/statuses")
async def list_workflow_statuses(
    project_id: Optional[uuid.UUID] = Query(None),
    include_archived: bool = Query(False),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(WorkflowStatus)
    if project_id:
        stmt = stmt.where(or_(WorkflowStatus.project_id.is_(None), WorkflowStatus.project_id == project_id))
    else:
        stmt = stmt.where(WorkflowStatus.project_id.is_(None))
    if not include_archived:
        stmt = stmt.where(WorkflowStatus.status == "active")
    stmt = stmt.order_by(WorkflowStatus.sort_order.asc(), WorkflowStatus.name.asc())
    rows = (await db.execute(stmt)).scalars().all()
    return {"data": [_serialize_status(s) for s in rows]}


@router.post("/statuses", status_code=status.HTTP_201_CREATED)
async def create_workflow_status(
    payload: StatusCreate,
    actor: User = Depends(require_permission("status:manage")),
    db: AsyncSession = Depends(get_db),
):
    ws = WorkflowStatus(**payload.model_dump())
    db.add(ws)
    await db.flush()
    await record_audit(
        db,
        actor=actor,
        action="status.created",
        entity_type="workflow_status",
        entity_id=str(ws.id),
        project_id=ws.project_id,
        what_changed=f"Created workflow status '{ws.name}' (closed={ws.is_closed}, aging={ws.is_aging})",
    )
    await db.commit()
    return {"status": "success", "workflow_status": _serialize_status(ws)}


@router.patch("/statuses/{status_id}")
async def update_workflow_status(
    status_id: uuid.UUID,
    payload: StatusUpdate,
    actor: User = Depends(require_permission("status:manage")),
    db: AsyncSession = Depends(get_db),
):
    ws = (await db.execute(select(WorkflowStatus).where(WorkflowStatus.id == status_id))).scalar_one_or_none()
    if not ws:
        raise HTTPException(status_code=404, detail="Workflow status not found")

    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(ws, k, v)

    await record_audit(
        db,
        actor=actor,
        action="status.updated",
        entity_type="workflow_status",
        entity_id=str(ws.id),
        project_id=ws.project_id,
        what_changed=f"Updated workflow status '{ws.name}'",
    )
    await db.commit()
    return {"status": "success", "workflow_status": _serialize_status(ws)}


# ---------------- Dynamic Role-Specific Ticket Raising Schema ----------------

@router.get("/projects/{project_id}/ticket-schema")
async def get_ticket_raising_schema(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns project-exclusive modules, categories, statuses, teams, and role-tailored form rules."""
    proj = await _get_project_or_404(db, project_id)
    role, perms = await check_project_permission(db, user, proj)
    form_mode = role.ticket_form_mode  # client | developer | business_support | admin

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

    # Assignable teams and users on this project (hidden from client form)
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

        team_ids = [t.id for t in teams_res]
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
        "project": {"id": str(proj.id), "code": proj.code, "name": proj.name, "space_type": proj.space_type},
        "form_mode": form_mode,
        "permissions": sorted(list(perms)),
        "capabilities": {
            "can_set_bs_brief": "ticket:translate" in perms or form_mode in ("business_support", "admin"),
            "can_assign_owner": "ticket:assign" in perms or "ticket:assign_juniors" in perms or form_mode in ("business_support", "admin"),
            "can_mark_internal_only": form_mode != "client",
            "can_set_deadline": form_mode != "client",
        },
        "modules": [
            {"id": str(m.id), "name": m.name, "visibility": m.visibility, "description": m.description}
            for m in mods
        ],
        "categories": [
            {"id": str(c.id), "name": c.name, "visibility": c.visibility, "default_severity": c.default_severity}
            for c in cats
        ],
        "statuses": [_serialize_status(s) for s in statuses],
        "severities": ["critical", "high", "medium", "low"],
        "assignable_teams": assignable_teams,
        "assignable_users": assignable_users,
    }


# ---------------- Business Support Cross-Project Visibility Hub ----------------

@router.get("/dashboards/business-support")
async def get_business_support_hub(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Cross-project status, blocked tickets, and dev team workload for Business Support & Admins."""
    role, perms = await get_effective_role_and_permissions(db, user)
    if role.dashboard_archetype == "client":
        raise HTTPException(status_code=403, detail="Not authorized for Business Support Hub")

    proj_stmt = await get_accessible_projects_query(db, user)
    projects = (await db.execute(proj_stmt.order_by(Project.space_type.asc(), Project.name.asc()))).scalars().all()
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

        for p in projects:
            p_tickets = [(t, ws) for t, ws in tickets if t.project_id == p.id]
            open_cnt = sum(1 for _, ws in p_tickets if not ws.is_closed)
            closed_cnt = sum(1 for _, ws in p_tickets if ws.is_closed)
            blocked_cnt = sum(1 for t, ws in p_tickets if not ws.is_closed and t.is_blocked)
            needs_translation = sum(1 for t, ws in p_tickets if not ws.is_closed and not t.bs_translated_brief and t.raised_by_perspective == "client")
            p_meetings = [m for m in meetings if m.project_id == p.id][:2]

            summary_cards.append({
                "id": str(p.id),
                "code": p.code,
                "name": p.name,
                "space_type": p.space_type,
                "client_org_name": p.client_org_name,
                "status": p.status,
                "health_summary": p.health_summary,
                "teams": teams_by_proj[p.id],
                "metrics": {
                    "total": len(p_tickets),
                    "open": open_cnt,
                    "closed": closed_cnt,
                    "blocked": blocked_cnt,
                    "needs_translation": needs_translation,
                },
                "recent_meetings": [
                    {"id": str(m.id), "title": m.title, "meeting_date": m.meeting_date.isoformat()}
                    for m in p_meetings
                ],
            })

    return {"projects": summary_cards, "viewer_archetype": role.dashboard_archetype, "permissions": sorted(list(perms))}
