from __future__ import annotations
import uuid
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, get_effective_role_and_permissions
from app.core.security import hash_password_async, verify_password_async
from app.db.session import get_db
from app.models import User
from app.services.audit_service import record_audit

from .helpers import (
    clean_username,
    load_related_user_names,
    load_user_teams,
    serialize_user_profile,
)
from .schemas import ChangePasswordRequest, PreferencesUpdate, ProfileUpdate

router = APIRouter()


@router.get("/me")
async def get_me(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    _, perms = await get_effective_role_and_permissions(db, user)
    teams = await load_user_teams(db, user.id)
    related_names = await load_related_user_names(db, user)
    return {"user": serialize_user_profile(user, perms, teams, related_names)}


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
        clean_uname = clean_username(payload.username)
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
    teams = await load_user_teams(db, user.id)
    related_names = await load_related_user_names(db, user)
    return {"status": "success", "user": serialize_user_profile(user, perms, teams, related_names)}


@router.post("/change-password")
async def change_my_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not await verify_password_async(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if payload.current_password == payload.new_password:
        raise HTTPException(status_code=400, detail="New password must differ from current password")

    user.password_hash = await hash_password_async(payload.new_password)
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
