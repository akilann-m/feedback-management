from __future__ import annotations
import uuid
from typing import Any, Dict

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Project, WorkflowStatus
from app.models.project import slugify_project_name


def sanitize_sla_minutes(raw: Dict[str, Any] | None, base: Dict[str, int] | None = None) -> Dict[str, int]:
    merged: Dict[str, int] = dict(base or {})
    if not isinstance(raw, dict):
        return merged
    for sev in ("critical", "high", "medium", "low"):
        if sev not in raw:
            continue
        if raw[sev] is None or raw[sev] == "":
            merged.pop(sev, None)
            continue
        try:
            val = int(raw[sev])
        except (TypeError, ValueError):
            raise HTTPException(status_code=422, detail=f"Invalid SLA duration for severity '{sev}'")
        if val < 1 or val > 525600:
            raise HTTPException(status_code=422, detail=f"SLA for '{sev}' must be between 1 minute and 525600 minutes")
        merged[sev] = val
    return merged


def resolve_project_sla_minutes(proj: Project) -> Dict[str, int]:
    settings_dict = proj.custom_settings or {}
    return sanitize_sla_minutes(settings_dict.get("sla_minutes"), {})


async def generate_unique_project_slug(
    db: AsyncSession, name: str, exclude_project_id: uuid.UUID | None = None
) -> str:
    base = slugify_project_name(name)
    stmt = select(Project.id, Project.slug).where(Project.slug.like(f"{base}%"))
    rows = (await db.execute(stmt)).all()
    existing = {
        s.lower()
        for pid, s in rows
        if exclude_project_id is None or pid != exclude_project_id
    }
    if base not in existing:
        return base
    idx = 2
    while True:
        candidate = f"{base[:148 - len(str(idx))]}-{idx}"
        if candidate not in existing:
            return candidate
        idx += 1


async def get_project_or_404(db: AsyncSession, project_ref: uuid.UUID | str) -> Project:
    if isinstance(project_ref, uuid.UUID):
        stmt = select(Project).where(Project.id == project_ref)
    else:
        ref = str(project_ref).strip()
        try:
            parsed = uuid.UUID(ref)
            stmt = select(Project).where(Project.id == parsed)
        except ValueError:
            stmt = select(Project).where(func.lower(Project.slug) == ref.lower())
    res = await db.execute(stmt)
    proj = res.scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    return proj


def clean_health_summary(summary: str | None) -> str | None:
    if summary == "Project initialized and ready for triage.":
        return None
    return summary


def serialize_status(s: WorkflowStatus) -> Dict[str, Any]:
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
