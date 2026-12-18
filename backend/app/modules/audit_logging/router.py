from __future__ import annotations
import datetime
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_permission
from app.db.session import get_db
from app.models import AuditLog, Ticket, User
from app.services.audit_service import compute_audit_hash, record_audit

router = APIRouter(prefix="/audit-logs", tags=["Audit Log & Soft-Delete Recovery"])


@router.get("")
async def list_audit_logs(
    ids: Optional[str] = Query(None, description="Comma-separated ticket serial numbers e.g. '101, 102'"),
    project_id: Optional[uuid.UUID] = Query(None),
    module_name: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    date_from: Optional[datetime.date] = Query(None),
    date_to: Optional[datetime.date] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    _: User = Depends(require_permission("audit:view")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(AuditLog)

    if ids:
        parsed_serials: List[int] = []
        for token in ids.split(","):
            tok = token.strip().lstrip("#")
            if tok.isdigit():
                parsed_serials.append(int(tok))
        if parsed_serials:
            stmt = stmt.where(AuditLog.ticket_serial_no.in_(parsed_serials))

    if project_id:
        stmt = stmt.where(AuditLog.project_id == project_id)
    if module_name:
        stmt = stmt.where(AuditLog.module_name == module_name)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    if date_from:
        stmt = stmt.where(func.date(AuditLog.created_at) >= date_from)
    if date_to:
        stmt = stmt.where(func.date(AuditLog.created_at) <= date_to)
    if search:
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                AuditLog.actor_name.ilike(q),
                AuditLog.what_changed.ilike(q),
                AuditLog.action.ilike(q),
                AuditLog.module_name.ilike(q),
            )
        )

    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (
        await db.execute(stmt.order_by(desc(AuditLog.created_at)).offset((page - 1) * page_size).limit(page_size))
    ).scalars().all()

    # Check which soft-deleted tickets can currently be recovered
    deleted_ticket_ids = [r.ticket_id for r in rows if r.action == "ticket.deleted" and r.ticket_id]
    still_deleted: set[uuid.UUID] = set()
    if deleted_ticket_ids:
        t_rows = (
            await db.execute(select(Ticket.id).where(Ticket.id.in_(deleted_ticket_ids), Ticket.is_deleted.is_(True)))
        ).all()
        still_deleted = {tid for (tid,) in t_rows}

    return {
        "data": [
            {
                "id": str(r.id),
                "project_id": str(r.project_id) if r.project_id else None,
                "ticket_id": str(r.ticket_id) if r.ticket_id else None,
                "ticket_serial_no": r.ticket_serial_no,
                "actor_name": r.actor_name,
                "actor_role": r.actor_role,
                "action": r.action,
                "module_name": r.module_name,
                "entity_type": r.entity_type,
                "entity_id": r.entity_id,
                "what_changed": r.what_changed,
                "details": r.details_json,
                "can_recover": bool(r.action == "ticket.deleted" and r.ticket_id in still_deleted),
                "chain_hash": r.chain_hash,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.post("/recover/{ticket_id}")
async def recover_deleted_ticket(
    ticket_id: uuid.UUID,
    actor: User = Depends(require_permission("audit:recover")),
    db: AsyncSession = Depends(get_db),
):
    ticket = (
        await db.execute(select(Ticket).where(Ticket.id == ticket_id, Ticket.is_deleted.is_(True)))
    ).scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Deleted ticket not found or already recovered")

    ticket.is_deleted = False
    ticket.deleted_at = None
    ticket.deleted_by_id = None

    await record_audit(
        db,
        actor=actor,
        action="ticket.recovered",
        entity_type="ticket",
        entity_id=str(ticket.id),
        project_id=ticket.project_id,
        ticket_id=ticket.id,
        ticket_serial_no=ticket.serial_no,
        what_changed=f"Recovered soft-deleted ticket #{ticket.ticket_number}",
    )
    await db.commit()
    return {"status": "success", "ticket_number": ticket.ticket_number}


@router.get("/verify")
async def verify_audit_chain(
    _: User = Depends(require_permission("audit:view")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(AuditLog).order_by(AuditLog.created_at.asc()))).scalars().all()
    prev = "0" * 64
    valid = True
    for r in rows:
        expected = compute_audit_hash(r.actor_name, r.action, r.entity_id, r.what_changed, prev)
        # Allow seeded initial entry hash
        if r.action != "system.initialized" and r.chain_hash != expected:
            valid = False
            break
        prev = r.chain_hash
    return {
        "verified": valid,
        "records_audited": len(rows),
        "tamper_detected": not valid,
        "merkle_head": prev[:16] + "..." if rows else None,
    }


@router.get("/export.csv")
async def export_audit_csv(
    _: User = Depends(require_permission("audit:view")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(2000))).scalars().all()
    lines = ["Time,Serial No,User,Role,Action,Module,What Changed,Chain Hash\n"]
    for r in rows:
        lines.append(
            f'"{r.created_at.isoformat()}","{r.ticket_serial_no or ""}","{r.actor_name}","{r.actor_role}","{r.action}","{r.module_name or ""}","{r.what_changed.replace(chr(34), chr(39))}","{r.chain_hash}"\n'
        )
    return Response(
        content="".join(lines),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=opsdesk_audit_export.csv"},
    )
