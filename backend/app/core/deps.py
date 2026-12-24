from __future__ import annotations
import uuid
from typing import Optional, Set

import jwt
from fastapi import Cookie, Depends, Header, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_token, is_token_revoked
from app.db.session import get_db
from app.models import (
    Project,
    ProjectMembership,
    ProjectTeam,
    Role,
    TeamMembership,
    User,
)


async def get_current_user(
    db: AsyncSession = Depends(get_db),
    access_token: Optional[str] = Cookie(default=None),
    authorization: Optional[str] = Header(default=None),
) -> User:
    token = access_token
    if not token and authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    try:
        payload = decode_token(token)
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )

    if payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type",
        )

    jti = payload.get("jti", "")
    if jti and await is_token_revoked(jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session revoked",
        )

    try:
        user_id = uuid.UUID(payload["sub"])
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid subject")

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive",
        )
    return user


async def get_effective_role_and_permissions(
    db: AsyncSession,
    user: User,
    project_id: Optional[uuid.UUID] = None,
) -> tuple[Role, Set[str]]:
    """Returns (effective_role, permission_keys) considering optional per-project role override."""
    effective_role = user.role
    if project_id is not None:
        res = await db.execute(
            select(ProjectMembership).where(
                ProjectMembership.project_id == project_id,
                ProjectMembership.user_id == user.id,
            )
        )
        membership = res.scalar_one_or_none()
        if membership and membership.project_role_id:
            role_res = await db.execute(select(Role).where(Role.id == membership.project_role_id))
            override = role_res.scalar_one_or_none()
            if override and override.is_active:
                effective_role = override

    perms = {p.key for p in effective_role.permissions}
    extra = (user.preferences or {}).get("granted_permissions") or []
    if isinstance(extra, list):
        perms.update(str(k) for k in extra if k)
    return effective_role, perms


def require_permission(perm_key: str):
    """Dependency factory verifying global role permission."""

    async def _checker(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        _, perms = await get_effective_role_and_permissions(db, user)
        if perm_key not in perms and user.role.slug != "super_admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing required permission: {perm_key}",
            )
        return user

    return _checker


async def check_project_permission(
    db: AsyncSession,
    user: User,
    project: Project,
    perm_key: Optional[str] = None,
) -> tuple[Role, Set[str]]:
    """Verifies user can access the project and optionally holds perm_key in that project."""
    role, perms = await get_effective_role_and_permissions(db, user, project.id)

    # Strict client space isolation: client dashboard users can NEVER access internal space
    if role.dashboard_archetype == "client" and project.space_type != "external":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Clients cannot access internal space projects",
        )

    has_global_view = "project:view_all" in perms or user.role.slug == "super_admin"
    has_space_view = (
        (project.space_type == "internal" and "project:view_internal" in perms)
        or (project.space_type == "external" and "project:view_external" in perms)
    )
    if not has_global_view and not has_space_view:
        # Must be explicitly assigned via membership or assigned team
        mem_res = await db.execute(
            select(ProjectMembership.id).where(
                ProjectMembership.project_id == project.id,
                ProjectMembership.user_id == user.id,
            )
        )
        direct_ok = mem_res.scalar_one_or_none() is not None

        team_ok = False
        if not direct_ok and role.dashboard_archetype != "client":
            team_res = await db.execute(
                select(ProjectTeam.team_id)
                .join(TeamMembership, TeamMembership.team_id == ProjectTeam.team_id)
                .where(
                    ProjectTeam.project_id == project.id,
                    TeamMembership.user_id == user.id,
                )
            )
            team_ok = team_res.scalar_one_or_none() is not None

        if not direct_ok and not team_ok:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not assigned to this project",
            )

    if perm_key and perm_key not in perms and user.role.slug != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Missing required project permission: {perm_key}",
        )

    return role, perms


async def get_accessible_projects_query(db: AsyncSession, user: User):
    """Returns SQLAlchemy select(Project) scoped strictly to user's space/membership/permissions."""
    role, perms = await get_effective_role_and_permissions(db, user)
    stmt = select(Project)

    if role.dashboard_archetype == "client":
        stmt = (
            stmt.join(ProjectMembership, ProjectMembership.project_id == Project.id)
            .where(
                ProjectMembership.user_id == user.id,
                Project.space_type == "external",
            )
        )
        return stmt

    if "project:view_all" in perms or user.role.slug == "super_admin":
        return stmt

    member_proj_ids = select(ProjectMembership.project_id).where(ProjectMembership.user_id == user.id)
    team_proj_ids = (
        select(ProjectTeam.project_id)
        .join(TeamMembership, TeamMembership.team_id == ProjectTeam.team_id)
        .where(TeamMembership.user_id == user.id)
    )
    conditions = [Project.id.in_(member_proj_ids), Project.id.in_(team_proj_ids)]
    if "project:view_internal" in perms:
        conditions.append(Project.space_type == "internal")
    if "project:view_external" in perms:
        conditions.append(Project.space_type == "external")
    return stmt.where(or_(*conditions))


def assert_hierarchy_authority(actor: User, target_role_rank: int, target_user: Optional[User] = None) -> None:
    """Validates hierarchy rank or direct reporting line for user/project delegation."""
    if actor.role.slug == "super_admin":
        return
    if target_user and target_user.reports_to_id == actor.id:
        return
    if actor.role.hierarchy_rank <= target_role_rank:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient hierarchy rank to manage or assign this user",
        )
