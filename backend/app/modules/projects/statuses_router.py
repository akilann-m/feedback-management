from __future__ import annotations
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, require_permission
from app.db.session import get_db
from app.models import Ticket, User, WorkflowStatus
from app.services.audit_service import record_audit

from .schemas import StatusCreate, StatusUpdate
from .serializers import serialize_status

router = APIRouter()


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
    return {"data": [serialize_status(s) for s in rows]}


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
    return {"status": "success", "workflow_status": serialize_status(ws)}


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
    return {"status": "success", "workflow_status": serialize_status(ws)}


@router.delete("/statuses/{status_id}")
async def delete_workflow_status(
    status_id: uuid.UUID,
    actor: User = Depends(require_permission("status:manage")),
    db: AsyncSession = Depends(get_db),
):
    ws = (await db.execute(select(WorkflowStatus).where(WorkflowStatus.id == status_id))).scalar_one_or_none()
    if not ws:
        raise HTTPException(status_code=404, detail="Workflow status not found")

    in_use_count = (
        await db.execute(select(func.count(Ticket.id)).where(Ticket.status_id == status_id))
    ).scalar_one()
    if in_use_count > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete status '{ws.name}' while {in_use_count} ticket(s) use it",
        )

    sname = ws.name
    spid = ws.project_id
    await db.delete(ws)
    await record_audit(
        db,
        actor=actor,
        action="status.deleted",
        entity_type="workflow_status",
        entity_id=str(status_id),
        project_id=spid,
        what_changed=f"Deleted workflow status '{sname}'",
    )
    await db.commit()
    return {"status": "success"}
