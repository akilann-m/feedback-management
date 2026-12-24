from __future__ import annotations
import datetime
from typing import Optional

import jwt
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_effective_role_and_permissions
from app.core.security import (
    create_token,
    decode_token,
    hash_password_async,
    is_token_revoked,
    revoke_token_jti,
    verify_password_async,
)
from app.db.session import get_db
from app.models import Role, User
from app.services.audit_service import record_audit

from .helpers import (
    generate_unique_username,
    load_related_user_names,
    load_user_teams,
    serialize_user_profile,
    set_auth_cookies,
)
from .schemas import InitialSetupRequest, LoginRequest, RegisterRequest

router = APIRouter()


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
    username = await generate_unique_username(db, clean_email, payload.username)
    parts = clean_name.split()
    initials = "".join(p[0] for p in parts).upper()[:2] or "SA"

    user = User(
        name=clean_name,
        username=username,
        email=clean_email,
        initials=initials,
        password_hash=await hash_password_async(payload.password),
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
    set_auth_cookies(response, access_tok, refresh_tok)

    _, perms = await get_effective_role_and_permissions(db, user)
    return {
        "status": "success",
        "access_token": access_tok,
        "user": serialize_user_profile(user, perms, []),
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
    username = await generate_unique_username(db, clean_email, payload.username)
    parts = clean_name.split()
    initials = "".join(p[0] for p in parts).upper()[:2] or "US"

    user = User(
        name=clean_name,
        username=username,
        email=clean_email,
        initials=initials,
        password_hash=await hash_password_async(payload.password),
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
    set_auth_cookies(response, access_tok, refresh_tok)
    _, perms = await get_effective_role_and_permissions(db, user)
    return {
        "status": "success",
        "pending_approval": False,
        "access_token": access_tok,
        "user": serialize_user_profile(user, perms, []),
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
    if not user or not await verify_password_async(payload.password, user.password_hash):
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
    set_auth_cookies(response, access_tok, refresh_tok)

    _, perms = await get_effective_role_and_permissions(db, user)
    teams = await load_user_teams(db, user.id)
    related_names = await load_related_user_names(db, user)
    return {
        "status": "success",
        "access_token": access_tok,
        "user": serialize_user_profile(user, perms, teams, related_names),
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
    set_auth_cookies(response, access_tok, new_refresh)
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
