from __future__ import annotations
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import (
    assert_hierarchy_authority,
    get_current_user,
    require_permission,
)
from app.core.security import hash_password_async
from app.db.session import get_db
from app.models import (
    Permission,
    Project,
    ProjectMembership,
    ProjectTeam,
    Role,
    Team,
    TeamMembership,
    Ticket,
    User,
    WorkflowStatus,
)
from app.modules.auth.router import _clean_username, _generate_unique_username
from app.services.audit_service import record_audit
from app.services.project_flag_service import sync_project_flags

router = APIRouter(prefix="/rbac", tags=["Dynamic RBAC, Users & Teams"])


class RoleCreate(BaseModel):
    slug: str = Field(..., min_length=2, max_length=64)
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = None
    dashboard_archetype: str = Field("developer", pattern="^(admin|business_support|developer|client)$")
    ticket_form_mode: str = Field("developer", pattern="^(admin|business_support|developer|client)$")
    hierarchy_rank: int = Field(30, ge=1, le=99)
    permission_keys: List[str] = Field(default_factory=list)


class RoleUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    dashboard_archetype: Optional[str] = Field(None, pattern="^(admin|business_support|developer|client)$")
    ticket_form_mode: Optional[str] = Field(None, pattern="^(admin|business_support|developer|client)$")
    hierarchy_rank: Optional[int] = Field(None, ge=1, le=99)
    permission_keys: Optional[List[str]] = None
    is_active: Optional[bool] = None


class UserCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    username: Optional[str] = Field(None, min_length=3, max_length=64)
    email: EmailStr
    password: str = Field("Opsdesk@2026", min_length=6)
    role_id: uuid.UUID
    seniority: str = Field("junior", pattern="^(lead|senior|junior|na)$")
    reports_to_id: Optional[uuid.UUID] = None
    shift: str = "Standard"
    availability: str = "available"
    backup_assignee_id: Optional[uuid.UUID] = None


class UserUpdate(BaseModel):
    name: Optional[str] = None
    username: Optional[str] = Field(None, min_length=3, max_length=64)
    role_id: Optional[uuid.UUID] = None
    seniority: Optional[str] = Field(None, pattern="^(lead|senior|junior|na)$")
    reports_to_id: Optional[uuid.UUID] = None
    shift: Optional[str] = None
    availability: Optional[str] = None
    backup_assignee_id: Optional[str] = None
    granted_permissions: Optional[List[str]] = None
    is_active: Optional[bool] = None


class TeamCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    team_type: str = Field("developer", pattern="^(developer|business_support|admin|qa|mixed)$")
    description: Optional[str] = None
    lead_user_id: Optional[uuid.UUID] = None
    member_user_ids: List[uuid.UUID] = Field(default_factory=list)


class TeamUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    team_type: Optional[str] = Field(None, pattern="^(developer|business_support|admin|qa|mixed)$")
    description: Optional[str] = None
    lead_user_id: Optional[uuid.UUID] = None
    member_user_ids: Optional[List[uuid.UUID]] = None


class TeamMembersUpdate(BaseModel):
    member_user_ids: List[uuid.UUID]
    lead_user_id: Optional[uuid.UUID] = None


@router.get("/permissions")
async def list_permissions(
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Permission).order_by(Permission.category, Permission.key))
    return {
        "data": [
            {"id": str(p.id), "key": p.key, "category": p.category, "description": p.description}
            for p in res.scalars().all()
        ]
    }


@router.get("/roles")
async def list_roles(
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Role).order_by(Role.hierarchy_rank.desc(), Role.name.asc()))
    return {
        "data": [
            {
                "id": str(r.id),
                "slug": r.slug,
                "name": r.name,
                "description": r.description,
                "dashboard_archetype": r.dashboard_archetype,
                "ticket_form_mode": r.ticket_form_mode,
                "hierarchy_rank": r.hierarchy_rank,
                "is_system_default": r.is_system_default,
                "is_active": r.is_active,
                "permissions": [p.key for p in r.permissions],
            }
            for r in res.scalars().all()
        ]
    }


@router.post("/roles", status_code=status.HTTP_201_CREATED)
async def create_role(
    payload: RoleCreate,
    actor: User = Depends(require_permission("role:manage")),
    db: AsyncSession = Depends(get_db),
):
    clean_slug = payload.slug.strip().lower().replace(" ", "_")
    dup = await db.execute(select(Role).where(Role.slug == clean_slug))
    if dup.scalar_one_or_none():
        raise HTTPException(status_code=400, detail=f"Role slug '{clean_slug}' already exists")

    perms_res = await db.execute(select(Permission).where(Permission.key.in_(payload.permission_keys)))
    perms = list(perms_res.scalars().all())

    role = Role(
        slug=clean_slug,
        name=payload.name.strip(),
        description=payload.description,
        dashboard_archetype=payload.dashboard_archetype,
        ticket_form_mode=payload.ticket_form_mode,
        hierarchy_rank=payload.hierarchy_rank,
        is_system_default=False,
        permissions=perms,
    )
    db.add(role)
    await db.flush()
    await record_audit(
        db,
        actor=actor,
        action="role.created",
        entity_type="role",
        entity_id=str(role.id),
        what_changed=f"Created dynamic role '{role.name}' (archetype={role.dashboard_archetype}, rank={role.hierarchy_rank})",
        details={"permissions": [p.key for p in perms]},
    )
    await db.commit()
    return {"status": "success", "role": {"id": str(role.id), "slug": role.slug, "name": role.name}}


@router.patch("/roles/{role_id}")
async def update_role(
    role_id: uuid.UUID,
    payload: RoleUpdate,
    actor: User = Depends(require_permission("role:manage")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Role).where(Role.id == role_id))
    role = res.scalar_one_or_none()
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")
    if role.slug == "super_admin" and payload.is_active is False:
        raise HTTPException(status_code=400, detail="Cannot deactivate Super Admin role")

    if payload.name is not None:
        role.name = payload.name.strip()
    if payload.description is not None:
        role.description = payload.description
    if payload.dashboard_archetype is not None:
        role.dashboard_archetype = payload.dashboard_archetype
    if payload.ticket_form_mode is not None:
        role.ticket_form_mode = payload.ticket_form_mode
    if payload.hierarchy_rank is not None and role.slug != "super_admin":
        role.hierarchy_rank = payload.hierarchy_rank
    if payload.is_active is not None:
        role.is_active = payload.is_active
    if payload.permission_keys is not None and role.slug != "super_admin":
        perms_res = await db.execute(select(Permission).where(Permission.key.in_(payload.permission_keys)))
        role.permissions = list(perms_res.scalars().all())

    await record_audit(
        db,
        actor=actor,
        action="role.updated",
        entity_type="role",
        entity_id=str(role.id),
        what_changed=f"Updated dynamic role '{role.name}'",
        details={"permissions": [p.key for p in role.permissions]},
    )
    await db.commit()
    return {"status": "success", "id": str(role.id)}


@router.delete("/roles/{role_id}")
async def delete_role(
    role_id: uuid.UUID,
    actor: User = Depends(require_permission("role:manage")),
    db: AsyncSession = Depends(get_db),
):
    role = (await db.execute(select(Role).where(Role.id == role_id))).scalar_one_or_none()
    if not role:
        raise HTTPException(status_code=404, detail="Role not found")
    if role.is_system_default or role.slug == "super_admin":
        raise HTTPException(status_code=400, detail="Cannot delete a system default role")

    assigned_users = (
        await db.execute(select(func.count(User.id)).where(User.role_id == role.id))
    ).scalar_one()
    if assigned_users > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete role '{role.name}' while {assigned_users} user(s) hold it",
        )

    for pm in (await db.execute(select(ProjectMembership).where(ProjectMembership.project_role_id == role.id))).scalars().all():
        pm.project_role_id = None

    rname = role.name
    await db.delete(role)
    await record_audit(
        db,
        actor=actor,
        action="role.deleted",
        entity_type="role",
        entity_id=str(role_id),
        what_changed=f"Deleted custom role '{rname}'",
    )
    await db.commit()
    return {"status": "success"}


@router.get("/users")
async def list_users(
    archetype: Optional[str] = Query(None),
    exclude_archetype: Optional[str] = Query(None),
    eligible_for_project_id: Optional[uuid.UUID] = Query(None),
    project_flag: Optional[int] = Query(None, ge=1),
    include_inactive: bool = Query(False),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User).join(Role, User.role_id == Role.id)
    if not include_inactive:
        stmt = stmt.where(User.is_active.is_(True))
    if archetype:
        stmt = stmt.where(Role.dashboard_archetype == archetype)
    if exclude_archetype:
        stmt = stmt.where(Role.dashboard_archetype != exclude_archetype)
    if eligible_for_project_id:
        proj = (await db.execute(select(Project).where(Project.id == eligible_for_project_id))).scalar_one_or_none()
        if proj and proj.space_type == "internal":
            stmt = stmt.where(Role.dashboard_archetype != "client")
    if project_flag is not None:
        stmt = stmt.where(User.project_flags.contains([project_flag]))
    stmt = stmt.order_by(Role.hierarchy_rank.desc(), User.name.asc())
    users = (await db.execute(stmt)).scalars().all()

    # Compute active open ticket counts per action_owner
    open_tickets_res = await db.execute(
        select(Ticket.action_owner_id)
        .join(WorkflowStatus, Ticket.status_id == WorkflowStatus.id)
        .where(Ticket.is_deleted.is_(False), WorkflowStatus.is_closed.is_(False), Ticket.action_owner_id.is_not(None))
    )
    counts: dict[uuid.UUID, int] = {}
    for (owner_id,) in open_tickets_res.all():
        counts[owner_id] = counts.get(owner_id, 0) + 1

    user_name_map = {u.id: u.name for u in users}
    return {
        "data": [
            {
                "id": str(u.id),
                "name": u.name,
                "username": u.username,
                "email": u.email,
                "initials": u.initials,
                "seniority": u.seniority,
                "reports_to_id": str(u.reports_to_id) if u.reports_to_id else None,
                "reports_to_name": user_name_map.get(u.reports_to_id) if u.reports_to_id else None,
                "availability": u.availability,
                "shift": u.shift,
                "backup_assignee_id": str(u.backup_assignee_id) if u.backup_assignee_id else None,
                "backup_assignee_name": user_name_map.get(u.backup_assignee_id) if u.backup_assignee_id else None,
                "active_tickets": counts.get(u.id, 0),
                "is_active": u.is_active,
                "project_flags": list(u.project_flags or []),
                "granted_permissions": list((u.preferences or {}).get("granted_permissions") or []),
                "role": {
                    "id": str(u.role.id),
                    "slug": u.role.slug,
                    "name": u.role.name,
                    "dashboard_archetype": u.role.dashboard_archetype,
                    "hierarchy_rank": u.role.hierarchy_rank,
                },
            }
            for u in users
        ]
    }


@router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreate,
    actor: User = Depends(require_permission("user:manage")),
    db: AsyncSession = Depends(get_db),
):
    clean_email = str(payload.email).lower().strip()
    dup = await db.execute(select(User).where(User.email == clean_email))
    if dup.scalar_one_or_none():
        raise HTTPException(status_code=400, detail=f"Email '{clean_email}' already registered")

    role_res = await db.execute(select(Role).where(Role.id == payload.role_id))
    target_role = role_res.scalar_one_or_none()
    if not target_role:
        raise HTTPException(status_code=404, detail="Role not found")

    assert_hierarchy_authority(actor, target_role.hierarchy_rank)

    parts = payload.name.strip().split()
    initials = "".join(p[0] for p in parts).upper()[:2] if parts else "US"
    username = await _generate_unique_username(db, clean_email, payload.username)
    new_user = User(
        name=payload.name.strip(),
        username=username,
        email=clean_email,
        initials=initials,
        password_hash=await hash_password_async(payload.password),
        role_id=target_role.id,
        seniority=payload.seniority,
        reports_to_id=payload.reports_to_id,
        shift=payload.shift,
        availability=payload.availability,
        backup_assignee_id=payload.backup_assignee_id,
    )
    db.add(new_user)
    await db.flush()
    await record_audit(
        db,
        actor=actor,
        action="user.created",
        entity_type="user",
        entity_id=str(new_user.id),
        what_changed=f"Onboarded user {new_user.name} ({target_role.name}, seniority={new_user.seniority})",
    )
    await db.commit()
    return {"status": "success", "user_id": str(new_user.id)}


@router.patch("/users/{user_id}")
async def update_user(
    user_id: uuid.UUID,
    payload: UserUpdate,
    actor: User = Depends(require_permission("user:manage")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(User).where(User.id == user_id))
    target = res.scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    assert_hierarchy_authority(actor, target.role.hierarchy_rank, target)

    if payload.name is not None:
        target.name = payload.name.strip()
        parts = target.name.split()
        target.initials = "".join(p[0] for p in parts).upper()[:2] or "US"
    if payload.username is not None:
        clean_uname = _clean_username(payload.username)
        dup_u = (
            await db.execute(
                select(User.id).where(func.lower(User.username) == clean_uname, User.id != target.id)
            )
        ).scalar_one_or_none()
        if dup_u:
            raise HTTPException(status_code=400, detail=f"User ID '{clean_uname}' is already taken")
        target.username = clean_uname
    if payload.role_id is not None:
        r_res = await db.execute(select(Role).where(Role.id == payload.role_id))
        new_role = r_res.scalar_one_or_none()
        if not new_role:
            raise HTTPException(status_code=404, detail="Role not found")
        assert_hierarchy_authority(actor, new_role.hierarchy_rank)
        target.role_id = new_role.id
    if payload.seniority is not None:
        target.seniority = payload.seniority
    if payload.reports_to_id is not None:
        target.reports_to_id = None if payload.reports_to_id == target.id else payload.reports_to_id
    if payload.shift is not None:
        target.shift = payload.shift
    if payload.availability is not None:
        target.availability = payload.availability
    if payload.backup_assignee_id is not None:
        if payload.backup_assignee_id == "":
            target.backup_assignee_id = None
        else:
            target.backup_assignee_id = uuid.UUID(payload.backup_assignee_id)
    if payload.granted_permissions is not None:
        valid_perms = (
            await db.execute(select(Permission.key).where(Permission.key.in_(payload.granted_permissions)))
        ).scalars().all()
        prefs = dict(target.preferences or {})
        prefs["granted_permissions"] = sorted(list(set(valid_perms)))
        target.preferences = prefs
    if payload.is_active is not None:
        target.is_active = payload.is_active

    await record_audit(
        db,
        actor=actor,
        action="user.updated",
        entity_type="user",
        entity_id=str(target.id),
        what_changed=f"Updated user {target.name} profile/hierarchy",
    )
    await db.commit()
    return {"status": "success"}


@router.delete("/users/{user_id}")
async def delete_user(
    user_id: uuid.UUID,
    actor: User = Depends(require_permission("user:manage")),
    db: AsyncSession = Depends(get_db),
):
    target = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == actor.id:
        raise HTTPException(status_code=400, detail="Cannot delete your own account")
    if target.role.slug == "super_admin":
        raise HTTPException(status_code=400, detail="Cannot delete Super Admin account")

    assert_hierarchy_authority(actor, target.role.hierarchy_rank, target)

    uname = target.name
    uemail = target.email
    await db.delete(target)
    await record_audit(
        db,
        actor=actor,
        action="user.deleted",
        entity_type="user",
        entity_id=str(user_id),
        what_changed=f"Deleted user '{uname}' ({uemail})",
    )
    await db.commit()
    return {"status": "success"}


@router.get("/teams")
async def list_teams(
    exclude_project_id: Optional[uuid.UUID] = Query(None),
    project_flag: Optional[int] = Query(None, ge=1),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Team).where(Team.is_active.is_(True))
    if exclude_project_id:
        assigned_sq = select(ProjectTeam.team_id).where(ProjectTeam.project_id == exclude_project_id)
        stmt = stmt.where(Team.id.not_in(assigned_sq))
    if project_flag is not None:
        stmt = stmt.where(Team.project_flags.contains([project_flag]))
    res = await db.execute(stmt.order_by(Team.name.asc()))
    teams = res.scalars().all()
    return {
        "data": [
            {
                "id": str(t.id),
                "name": t.name,
                "team_type": t.team_type,
                "description": t.description,
                "lead_user_id": str(t.lead_user_id) if t.lead_user_id else None,
                "project_flags": list(t.project_flags or []),
                "members": [
                    {
                        "user_id": str(m.user_id),
                        "name": m.user.name,
                        "email": m.user.email,
                        "initials": m.user.initials,
                        "seniority": m.user.seniority,
                        "role_name": m.user.role.name,
                        "team_role": m.team_role,
                    }
                    for m in t.memberships
                ],
            }
            for t in teams
        ]
    }


@router.post("/teams", status_code=status.HTTP_201_CREATED)
async def create_team(
    payload: TeamCreate,
    actor: User = Depends(require_permission("team:manage")),
    db: AsyncSession = Depends(get_db),
):
    clean_name = payload.name.strip()
    dup = await db.execute(select(Team).where(func.lower(Team.name) == clean_name.lower()))
    if dup.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Team name already exists")

    team = Team(
        name=clean_name,
        team_type=payload.team_type,
        description=payload.description.strip() if payload.description else None,
        lead_user_id=payload.lead_user_id,
    )
    db.add(team)
    await db.flush()

    member_ids = set(payload.member_user_ids)
    if payload.lead_user_id:
        member_ids.add(payload.lead_user_id)
    for uid in member_ids:
        db.add(
            TeamMembership(
                team_id=team.id,
                user_id=uid,
                team_role="lead" if uid == payload.lead_user_id else "member",
            )
        )

    await sync_project_flags(db)
    await record_audit(
        db,
        actor=actor,
        action="team.created",
        entity_type="team",
        entity_id=str(team.id),
        what_changed=f"Created {team.team_type} team '{team.name}' with {len(member_ids)} members",
    )
    await db.commit()
    return {"status": "success", "team_id": str(team.id)}


@router.patch("/teams/{team_id}")
async def update_team(
    team_id: uuid.UUID,
    payload: TeamUpdate,
    actor: User = Depends(require_permission("team:manage")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Team).where(Team.id == team_id))
    team = res.scalar_one_or_none()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    if payload.name is not None:
        clean_name = payload.name.strip()
        if len(clean_name) < 2:
            raise HTTPException(status_code=400, detail="Team name must be at least 2 characters")
        dup = (
            await db.execute(
                select(Team.id).where(func.lower(Team.name) == clean_name.lower(), Team.id != team.id)
            )
        ).scalar_one_or_none()
        if dup:
            raise HTTPException(status_code=400, detail="Team name already exists")
        team.name = clean_name

    if payload.team_type is not None:
        team.team_type = payload.team_type

    if "description" in payload.model_fields_set:
        team.description = payload.description.strip() if payload.description else None

    if "lead_user_id" in payload.model_fields_set:
        if payload.lead_user_id is not None:
            lead_exists = (
                await db.execute(select(User.id).where(User.id == payload.lead_user_id))
            ).scalar_one_or_none()
            if not lead_exists:
                raise HTTPException(status_code=404, detail="Selected team lead was not found")
        team.lead_user_id = payload.lead_user_id

    if payload.member_user_ids is not None or "lead_user_id" in payload.model_fields_set:
        member_ids = (
            set(payload.member_user_ids)
            if payload.member_user_ids is not None
            else {m.user_id for m in team.memberships}
        )
        if team.lead_user_id:
            member_ids.add(team.lead_user_id)
        if member_ids:
            valid_ids = set(
                (await db.execute(select(User.id).where(User.id.in_(member_ids)))).scalars().all()
            )
            missing = member_ids - valid_ids
            if missing:
                raise HTTPException(status_code=404, detail="One or more selected team members were not found")

        team.memberships.clear()
        await db.flush()
        for uid in member_ids:
            team.memberships.append(
                TeamMembership(
                    team_id=team.id,
                    user_id=uid,
                    team_role="lead" if uid == team.lead_user_id else "member",
                )
            )

    await sync_project_flags(db)
    await record_audit(
        db,
        actor=actor,
        action="team.updated",
        entity_type="team",
        entity_id=str(team.id),
        what_changed=f"Updated team '{team.name}' ({team.team_type}, {len(team.memberships)} members)",
    )
    await db.commit()
    return {"status": "success", "team_id": str(team.id)}


@router.put("/teams/{team_id}/members")
async def replace_team_members(
    team_id: uuid.UUID,
    payload: TeamMembersUpdate,
    actor: User = Depends(require_permission("team:manage")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Team).where(Team.id == team_id))
    team = res.scalar_one_or_none()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    if payload.lead_user_id is not None:
        team.lead_user_id = payload.lead_user_id

    team.memberships.clear()
    await db.flush()

    member_ids = set(payload.member_user_ids)
    if team.lead_user_id:
        member_ids.add(team.lead_user_id)
    for uid in member_ids:
        team.memberships.append(
            TeamMembership(
                team_id=team.id,
                user_id=uid,
                team_role="lead" if uid == team.lead_user_id else "member",
            )
        )

    await sync_project_flags(db)
    await record_audit(
        db,
        actor=actor,
        action="team.members_updated",
        entity_type="team",
        entity_id=str(team.id),
        what_changed=f"Updated roster for team '{team.name}' ({len(member_ids)} members)",
    )
    await db.commit()
    return {"status": "success"}


@router.delete("/teams/{team_id}")
async def delete_team(
    team_id: uuid.UUID,
    actor: User = Depends(require_permission("team:manage")),
    db: AsyncSession = Depends(get_db),
):
    team = (await db.execute(select(Team).where(Team.id == team_id))).scalar_one_or_none()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    tname = team.name
    await db.delete(team)
    await sync_project_flags(db)
    await record_audit(
        db,
        actor=actor,
        action="team.deleted",
        entity_type="team",
        entity_id=str(team_id),
        what_changed=f"Deleted team '{tname}'",
    )
    await db.commit()
    return {"status": "success"}
