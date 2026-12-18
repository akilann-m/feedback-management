from __future__ import annotations
import uuid
from typing import Any, Dict

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Project, WorkflowStatus


async def get_project_or_404(db: AsyncSession, project_id: uuid.UUID) -> Project:
    res = await db.execute(select(Project).where(Project.id == project_id))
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
