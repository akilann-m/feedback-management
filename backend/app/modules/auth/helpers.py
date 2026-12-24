from __future__ import annotations
import re
import uuid
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Team, TeamMembership, User

USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,63}$")


def clean_username(raw: str) -> str:
    val = raw.strip().lower()
    if not USERNAME_RE.match(val):
        raise HTTPException(
            status_code=400,
            detail="User ID must be 3–64 characters using lowercase letters, numbers, dots, underscores, or hyphens",
        )
    return val


async def generate_unique_username(db: AsyncSession, email: str, preferred: Optional[str] = None) -> str:
    if preferred and preferred.strip():
        candidate = clean_username(preferred)
        dup = (await db.execute(select(User.id).where(func.lower(User.username) == candidate))).scalar_one_or_none()
        if dup:
            raise HTTPException(status_code=400, detail=f"User ID '{candidate}' is already taken")
        return candidate

    base = re.sub(r"[^a-z0-9._-]", "", email.split("@")[0].lower())
    if len(base) < 3:
        base = f"user_{base}" if base else "user"
    candidate = base[:56]
    idx = 2
    while (await db.execute(select(User.id).where(func.lower(User.username) == candidate))).scalar_one_or_none():
        candidate = f"{base[:50]}_{idx}"
        idx += 1
    return candidate


def serialize_user_profile(
    user: User,
    perms: set[str],
    teams: List[Dict[str, Any]],
    related_names: Optional[Dict[uuid.UUID, str]] = None,
) -> Dict[str, Any]:
    names = related_names or {}
    return {
        "id": str(user.id),
        "name": user.name,
        "username": user.username,
        "email": user.email,
        "initials": user.initials,
        "seniority": user.seniority,
        "availability": user.availability,
        "shift": user.shift,
        "reports_to_id": str(user.reports_to_id) if user.reports_to_id else None,
        "reports_to_name": names.get(user.reports_to_id) if user.reports_to_id else None,
        "backup_assignee_id": str(user.backup_assignee_id) if user.backup_assignee_id else None,
        "backup_assignee_name": names.get(user.backup_assignee_id) if user.backup_assignee_id else None,
        "preferences": user.preferences or {},
        "project_flags": list(user.project_flags or []),
        "role": {
            "id": str(user.role.id),
            "slug": user.role.slug,
            "name": user.role.name,
            "dashboard_archetype": user.role.dashboard_archetype,
            "ticket_form_mode": user.role.ticket_form_mode,
            "hierarchy_rank": user.role.hierarchy_rank,
        },
        "permissions": sorted(list(perms)),
        "teams": teams,
    }


async def load_related_user_names(db: AsyncSession, user: User) -> Dict[uuid.UUID, str]:
    ids = [uid for uid in (user.reports_to_id, user.backup_assignee_id) if uid is not None]
    if not ids:
        return {}
    res = await db.execute(select(User.id, User.name).where(User.id.in_(ids)))
    return {uid: name for uid, name in res.all()}


async def load_user_teams(db: AsyncSession, user_id) -> List[Dict[str, Any]]:
    res = await db.execute(
        select(Team, TeamMembership.team_role)
        .join(TeamMembership, TeamMembership.team_id == Team.id)
        .where(TeamMembership.user_id == user_id, Team.is_active.is_(True))
    )
    return [
        {"id": str(t.id), "name": t.name, "team_type": t.team_type, "team_role": trole}
        for t, trole in res.all()
    ]


def set_auth_cookies(response: Response, access_tok: str, refresh_tok: str) -> None:
    response.set_cookie(
        key="access_token",
        value=access_tok,
        httponly=True,
        samesite="lax",
        secure=settings.COOKIE_SECURE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )
    response.set_cookie(
        key="refresh_token",
        value=refresh_tok,
        httponly=True,
        samesite="lax",
        secure=settings.COOKIE_SECURE,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )
