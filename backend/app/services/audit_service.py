from __future__ import annotations
import hashlib
import uuid
from typing import Any, Optional

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuditLog, User


def compute_audit_hash(
    actor_name: str,
    action: str,
    entity_id: str,
    what_changed: str,
    prev_hash: str,
) -> str:
    seed = f"{actor_name}:{action}:{entity_id}:{what_changed}:{prev_hash}"
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()


async def record_audit(
    db: AsyncSession,
    *,
    actor: Optional[User],
    action: str,
    entity_type: str,
    entity_id: str,
    what_changed: str,
    project_id: Optional[uuid.UUID] = None,
    ticket_id: Optional[uuid.UUID] = None,
    ticket_serial_no: Optional[int] = None,
    module_name: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
    actor_name_override: Optional[str] = None,
    actor_role_override: Optional[str] = None,
) -> AuditLog:
    """Appends a SHA-256 hash-chained audit log row to PostgreSQL."""
    prev_res = await db.execute(select(AuditLog.chain_hash).order_by(desc(AuditLog.created_at)).limit(1))
    prev_hash = prev_res.scalar_one_or_none() or ("0" * 64)

    actor_name = actor_name_override or (actor.name if actor else "System")
    actor_role = actor_role_override or (actor.role.name if actor and actor.role else "System")

    chain_hash = compute_audit_hash(actor_name, action, entity_id, what_changed, prev_hash)
    entry = AuditLog(
        project_id=project_id,
        ticket_id=ticket_id,
        ticket_serial_no=ticket_serial_no,
        actor_id=actor.id if actor else None,
        actor_name=actor_name,
        actor_role=actor_role,
        action=action,
        module_name=module_name,
        entity_type=entity_type,
        entity_id=entity_id,
        what_changed=what_changed,
        details_json=details or {},
        chain_hash=chain_hash,
    )
    db.add(entry)
    return entry
