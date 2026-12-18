from __future__ import annotations
import datetime
import re
import uuid
from typing import Any, Dict, List, Optional

import jwt
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user, get_effective_role_and_permissions
from app.core.security import (
    create_token,
    decode_token,
    hash_password,
    is_token_revoked,
    revoke_token_jti,
    verify_password,
)
from app.db.session import get_db
from app.models import Role, Team, TeamMembership, User
from app.services.audit_service import record_audit

router = APIRouter(prefix="/auth", tags=["Authentication"])


USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,63}$")


def _clean_username(raw: str) -> str:
    val = raw.strip().lower()
    if not USERNAME_RE.match(val):
        raise HTTPException(
            status_code=400,
            detail="User ID must be 3–64 characters using lowercase letters, numbers, dots, underscores, or hyphens",
        )
    return val


async def _generate_unique_username(db: AsyncSession, email: str, preferred: Optional[str] = None) -> str:
    if preferred and preferred.strip():
        candidate = _clean_username(preferred)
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


class LoginRequest(BaseModel):
    identifier: Optional[str] = None
    email: Optional[str] = None
    password: str


class InitialSetupRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    username: Optional[str] = Field(None, min_length=3, max_length=64)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    username: Optional[str] = Field(None, min_length=3, max_length=64)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    account_type: str = Field("client", pattern="^(client|developer|business_support)$")


class PreferencesUpdate(BaseModel):
    theme: Optional[str] = None
    column_filters: Optional[Dict[str, List[str]]] = None
    availability: Optional[str] = None


class ProfileUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    username: Optional[str] = Field(None, min_length=3, max_length=64)
    email: Optional[EmailStr] = None
    initials: Optional[str] = Field(None, min_length=1, max_length=4)
    shift: Optional[str] = Field(None, min_length=1, max_length=80)
    availability: Optional[str] = Field(None, pattern="^(available|on_break|offline|on_leave)$")
    backup_assignee_id: Optional[str] = None
    job_title: Optional[str] = Field(None, max_length=120)
    phone: Optional[str] = Field(None, max_length=40)
    timezone: Optional[str] = Field(None, max_length=64)
    status_note: Optional[str] = Field(None, max_length=160)
    theme: Optional[str] = Field(None, pattern="^(light|dark)$")
    notify_on_assign: Optional[bool] = None
    notify_on_status_change: Optional[bool] = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=6, max_length=128)


def _serialize_user_profile(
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


async def _load_related_user_names(db: AsyncSession, user: User) -> Dict[uuid.UUID, str]:
    ids = [uid for uid in (user.reports_to_id, user.backup_assignee_id) if uid is not None]
    if not ids:
        return {}
    res = await db.execute(select(User.id, User.name).where(User.id.in_(ids)))
    return {uid: name for uid, name in res.all()}


async def _load_user_teams(db: AsyncSession, user_id) -> List[Dict[str, Any]]:
    res = await db.execute(
        select(Team, TeamMembership.team_role)
        .join(TeamMembership, TeamMembership.team_id == Team.id)
        .where(TeamMembership.user_id == user_id, Team.is_active.is_(True))
    )
    return [
        {"id": str(t.id), "name": t.name, "team_type": t.team_type, "team_role": trole}
        for t, trole in res.all()
    ]


def _set_auth_cookies(response: Response, access_tok: str, refresh_tok: str) -> None:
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


@router.get("/setup-status")
async def get_setup_status(db: AsyncSession = Depends(get_db)):
    """Returns true when zero users exist so the initial Super Admin can be created from scratch."""
    count = (await db.execute(select(func.count(User.id)))).scalar_one()
    return {"needs_setup": count == 0}


@router.post("/setup-admin", status_code=status.HTTP_201_CREATED)
async def setup_initial_super_admin(
    payload: InitialSetupRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """One-time bootstrap creating the very first Super Admin on a clean database."""
    count = (await db.execute(select(func.count(User.id)))).scalar_one()
    if count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Workspace already initialized. Please sign in.",
        )

    sa_role = (await db.execute(select(Role).where(Role.slug == "super_admin"))).scalar_one_or_none()
    if not sa_role:
        raise HTTPException(status_code=500, detail="System roles not initialized")

    clean_name = payload.name.strip()
    clean_email = str(payload.email).lower().strip()
    username = await _generate_unique_username(db, clean_email, payload.username)
    parts = clean_name.split()
    initials = "".join(p[0] for p in parts).upper()[:2] or "SA"

    user = User(
        name=clean_name,
        username=username,
        email=clean_email,
        initials=initials,
        password_hash=hash_password(payload.password),
        role_id=sa_role.id,
        seniority="lead",
        shift="Standard",
        preferences={"theme": "light"},
    )
    db.add(user)
    await db.flush()

    await record_audit(
        db,
        actor=user,
        actor_name_override=user.name,
        actor_role_override="Super Admin",
        action="system.super_admin_initialized",
        entity_type="user",
        entity_id=str(user.id),
        what_changed=f"Initialized workspace with Super Admin '{user.name}' ({user.email})",
    )
    await db.commit()
    await db.refresh(user)

    access_tok, _ = create_token(
        subject=str(user.id),
        token_type="access",
        expires_delta=datetime.timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        extra_claims={"role": user.role.slug},
    )
    refresh_tok, _ = create_token(
        subject=str(user.id),
        token_type="refresh",
        expires_delta=datetime.timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    _set_auth_cookies(response, access_tok, refresh_tok)

    _, perms = await get_effective_role_and_permissions(db, user)
    return {
        "status": "success",
        "access_token": access_tok,
        "user": _serialize_user_profile(user, perms, []),
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register_user(
    payload: RegisterRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Self-registration for Clients (active immediately with zero project access until assigned)
    and Developers / Business Support (pending Super Admin approval).
    """
    clean_email = str(payload.email).lower().strip()
    dup = (await db.execute(select(User).where(User.email == clean_email))).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    role_slug_map = {
        "client": ("client", "na", True),
        "developer": ("junior_dev", "junior", False),
        "business_support": ("business_support", "lead", False),
    }
    target_slug, seniority, auto_active = role_slug_map[payload.account_type]
    role = (await db.execute(select(Role).where(Role.slug == target_slug))).scalar_one_or_none()
    if not role:
        raise HTTPException(status_code=500, detail="Target role not configured")

    clean_name = payload.name.strip()
    username = await _generate_unique_username(db, clean_email, payload.username)
    parts = clean_name.split()
    initials = "".join(p[0] for p in parts).upper()[:2] or "US"

    user = User(
        name=clean_name,
        username=username,
        email=clean_email,
        initials=initials,
        password_hash=hash_password(payload.password),
        role_id=role.id,
        seniority=seniority,
        is_active=auto_active,
        preferences={"theme": "light"},
    )
    db.add(user)
    await db.flush()

    await record_audit(
        db,
        actor=user,
        actor_name_override=user.name,
        actor_role_override=role.name,
        action="user.registered",
        entity_type="user",
        entity_id=str(user.id),
        what_changed=f"Self-registered as {role.name} ({'active' if auto_active else 'pending approval'})",
    )
    await db.commit()
    await db.refresh(user)

    if not auto_active:
        return {
            "status": "pending_approval",
            "pending_approval": True,
            "message": f"Registration received for {user.email}. A Super Admin / Admin must approve your {role.name} account before sign-in.",
        }

    access_tok, _ = create_token(
        subject=str(user.id),
        token_type="access",
        expires_delta=datetime.timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        extra_claims={"role": user.role.slug},
    )
    refresh_tok, _ = create_token(
        subject=str(user.id),
        token_type="refresh",
        expires_delta=datetime.timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    _set_auth_cookies(response, access_tok, refresh_tok)
    _, perms = await get_effective_role_and_permissions(db, user)
    return {
        "status": "success",
        "pending_approval": False,
        "access_token": access_tok,
        "user": _serialize_user_profile(user, perms, []),
    }


@router.post("/login")
async def login(payload: LoginRequest, response: Response, db: AsyncSession = Depends(get_db)):
    raw_id = (payload.identifier or payload.email or "").strip().lower()
    if not raw_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User ID or email is required")
    res = await db.execute(
        select(User).where(or_(User.email == raw_id, func.lower(User.username) == raw_id))
    )
    user = res.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid User ID, email, or password")
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is pending Admin/Super Admin approval",
        )

    access_tok, _ = create_token(
        subject=str(user.id),
        token_type="access",
        expires_delta=datetime.timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        extra_claims={"role": user.role.slug},
    )
    refresh_tok, _ = create_token(
        subject=str(user.id),
        token_type="refresh",
        expires_delta=datetime.timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    _set_auth_cookies(response, access_tok, refresh_tok)

    _, perms = await get_effective_role_and_permissions(db, user)
    teams = await _load_user_teams(db, user.id)
    related_names = await _load_related_user_names(db, user)
    return {
        "status": "success",
        "access_token": access_tok,
        "user": _serialize_user_profile(user, perms, teams, related_names),
    }


@router.post("/refresh")
async def refresh_session(
    response: Response,
    refresh_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
):
    if not refresh_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token missing")
    try:
        payload = decode_token(refresh_token)
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    if payload.get("type") != "refresh" or await is_token_revoked(payload.get("jti", "")):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh session revoked")

    res = await db.execute(select(User).where(User.id == payload["sub"]))
    user = res.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive")

    access_tok, _ = create_token(
        subject=str(user.id),
        token_type="access",
        expires_delta=datetime.timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        extra_claims={"role": user.role.slug},
    )
    new_refresh, _ = create_token(
        subject=str(user.id),
        token_type="refresh",
        expires_delta=datetime.timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    _set_auth_cookies(response, access_tok, new_refresh)
    return {"status": "success", "access_token": access_tok}


@router.post("/logout")
async def logout(
    response: Response,
    access_token: Optional[str] = Cookie(default=None),
    refresh_token: Optional[str] = Cookie(default=None),
):
    for tok in (access_token, refresh_token):
        if tok:
            try:
                p = decode_token(tok)
                ttl = int(p["exp"] - datetime.datetime.now(datetime.timezone.utc).timestamp())
                await revoke_token_jti(p["jti"], ttl)
            except Exception:
                pass
    response.delete_cookie("access_token")
    response.delete_cookie("refresh_token")
    return {"status": "success"}


@router.get("/me")
async def get_me(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    _, perms = await get_effective_role_and_permissions(db, user)
    teams = await _load_user_teams(db, user.id)
    related_names = await _load_related_user_names(db, user)
    return {"user": _serialize_user_profile(user, perms, teams, related_names)}


@router.patch("/profile")
async def update_my_profile(
    payload: ProfileUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    changed_fields: List[str] = []

    if payload.name is not None:
        clean_name = payload.name.strip()
        if len(clean_name) < 2:
            raise HTTPException(status_code=400, detail="Name must be at least 2 characters")
        if clean_name != user.name:
            user.name = clean_name
            changed_fields.append("name")
            if payload.initials is None:
                parts = clean_name.split()
                user.initials = "".join(p[0] for p in parts).upper()[:2] or "US"

    if payload.username is not None:
        clean_uname = _clean_username(payload.username)
        if clean_uname != (user.username or "").lower():
            dup_u = (
                await db.execute(
                    select(User.id).where(func.lower(User.username) == clean_uname, User.id != user.id)
                )
            ).scalar_one_or_none()
            if dup_u:
                raise HTTPException(status_code=400, detail=f"User ID '{clean_uname}' is already taken")
            user.username = clean_uname
            changed_fields.append("username")

    if payload.email is not None:
        clean_email = str(payload.email).lower().strip()
        if clean_email != user.email:
            dup_e = (
                await db.execute(select(User.id).where(User.email == clean_email, User.id != user.id))
            ).scalar_one_or_none()
            if dup_e:
                raise HTTPException(status_code=400, detail=f"Email '{clean_email}' is already registered")
            user.email = clean_email
            changed_fields.append("email")

    if payload.initials is not None:
        clean_initials = payload.initials.strip().upper()[:4]
        if not clean_initials:
            raise HTTPException(status_code=400, detail="Initials cannot be empty")
        if clean_initials != user.initials:
            user.initials = clean_initials
            changed_fields.append("initials")

    if payload.shift is not None:
        clean_shift = payload.shift.strip()
        if clean_shift and clean_shift != user.shift:
            user.shift = clean_shift
            changed_fields.append("shift")

    if payload.availability is not None and payload.availability != user.availability:
        user.availability = payload.availability
        changed_fields.append(f"availability={payload.availability}")

    if payload.backup_assignee_id is not None:
        if payload.backup_assignee_id == "":
            if user.backup_assignee_id is not None:
                user.backup_assignee_id = None
                changed_fields.append("backup_assignee=none")
        else:
            try:
                backup_uuid = uuid.UUID(payload.backup_assignee_id)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail="Invalid backup assignee ID") from exc
            if backup_uuid == user.id:
                raise HTTPException(status_code=400, detail="Cannot select yourself as backup assignee")
            target_res = await db.execute(select(User).where(User.id == backup_uuid, User.is_active.is_(True)))
            if not target_res.scalar_one_or_none():
                raise HTTPException(status_code=404, detail="Backup assignee not found")
            if user.backup_assignee_id != backup_uuid:
                user.backup_assignee_id = backup_uuid
                changed_fields.append("backup_assignee")

    prefs = dict(user.preferences or {})
    profile_meta = dict(prefs.get("profile") or {})

    for key in ("job_title", "phone", "timezone", "status_note"):
        val = getattr(payload, key)
        if val is not None:
            cleaned = val.strip()
            if profile_meta.get(key, "") != cleaned:
                profile_meta[key] = cleaned
                changed_fields.append(key)

    prefs["profile"] = profile_meta
    if payload.theme is not None:
        prefs["theme"] = payload.theme
    if payload.notify_on_assign is not None:
        prefs["notify_on_assign"] = payload.notify_on_assign
    if payload.notify_on_status_change is not None:
        prefs["notify_on_status_change"] = payload.notify_on_status_change
    user.preferences = prefs

    if changed_fields:
        await record_audit(
            db,
            actor=user,
            action="user.profile_updated",
            entity_type="user",
            entity_id=str(user.id),
            what_changed=f"Updated own profile ({', '.join(changed_fields)})",
        )

    await db.commit()
    await db.refresh(user)
    _, perms = await get_effective_role_and_permissions(db, user)
    teams = await _load_user_teams(db, user.id)
    related_names = await _load_related_user_names(db, user)
    return {"status": "success", "user": _serialize_user_profile(user, perms, teams, related_names)}


@router.post("/change-password")
async def change_my_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if payload.current_password == payload.new_password:
        raise HTTPException(status_code=400, detail="New password must differ from current password")

    user.password_hash = hash_password(payload.new_password)
    await record_audit(
        db,
        actor=user,
        action="user.password_changed",
        entity_type="user",
        entity_id=str(user.id),
        what_changed=f"User '{user.name}' changed their account password",
    )
    await db.commit()
    return {"status": "success", "message": "Password updated successfully"}


@router.patch("/preferences")
async def update_preferences(
    payload: PreferencesUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    prefs = dict(user.preferences or {})
    if payload.theme in ("dark", "light"):
        prefs["theme"] = payload.theme
    if payload.column_filters is not None:
        cf = dict(prefs.get("column_filters") or {})
        cf.update(payload.column_filters)
        prefs["column_filters"] = cf
    user.preferences = prefs
    if payload.availability in ("available", "on_break", "offline", "on_leave"):
        user.availability = payload.availability
    await db.commit()
    return {"status": "success", "preferences": user.preferences, "availability": user.availability}
