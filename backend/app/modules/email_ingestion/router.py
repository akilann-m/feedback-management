from __future__ import annotations
import hashlib
import hmac
import re
import secrets
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.sanitizer import redact_secrets
from app.db.session import get_db
from app.models import EmailDeliveryLog, Project, SourceMailbox, Ticket, TicketComment, WorkflowStatus
from app.modules.email_ingestion.thread_tracker import parse_ticket_token
from app.services.audit_service import record_audit
from app.services.email_service import email_dispatcher

router = APIRouter(prefix="/webhooks/email", tags=["Inbound Email Ingestion (Manual / Deterministic)"])


def generate_webhook_signature(message_id: str) -> str:
    return hmac.new(settings.WEBHOOK_SECRET.encode("utf-8"), message_id.encode("utf-8"), hashlib.sha256).hexdigest()


class InboundEmailWebhook(BaseModel):
    message_id: str
    from_email: str
    from_name: Optional[str] = "External Sender"
    to_email: str
    subject: str
    body_text: str
    project_code: Optional[str] = None
    headers: Optional[Dict[str, Any]] = None


@router.post("/inbound")
async def receive_inbound_email(
    payload: InboundEmailWebhook,
    x_webhook_signature: Optional[str] = Header(None),
    db: AsyncSession = Depends(get_db),
):
    """
    100% deterministic inbound email ingestion (Zero AI):
    1. Optional HMAC-SHA256 verification
    2. Anti-loop suppression
    3. Message-ID deduplication persisted in EmailDeliveryLog
    4. Credential redaction (pure regex)
    5. Reply threading via subaddress token (+tk-...) or ticket number in subject
    6. Otherwise creates a manual-triage ticket in the mapped project with default Open status
    """
    if x_webhook_signature:
        expected = generate_webhook_signature(payload.message_id)
        if not hmac.compare_digest(x_webhook_signature, expected):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook HMAC signature")

    if email_dispatcher.is_system_email(payload.from_email, payload.headers):
        return {"status": "ignored", "reason": "loop_detected"}

    # Deduplication by RFC 2822 Message-ID
    dup = (
        await db.execute(
            select(EmailDeliveryLog.id).where(
                EmailDeliveryLog.direction == "inbound",
                EmailDeliveryLog.message_id == payload.message_id.strip(),
            )
        )
    ).scalar_one_or_none()
    if dup:
        return {"status": "success", "duplicate": True}

    scrubbed = redact_secrets(payload.body_text)

    # Check reply threading
    token = parse_ticket_token(payload.to_email)
    matched_ticket: Optional[Ticket] = None
    if token:
        matched_ticket = (await db.execute(select(Ticket).where(Ticket.ticket_token == token, Ticket.is_deleted.is_(False)))).scalar_one_or_none()
    if not matched_ticket and payload.subject:
        m = re.search(r"\b([A-Z]{2,10}-\d{4,6})\b", payload.subject)
        if m:
            matched_ticket = (
                await db.execute(select(Ticket).where(Ticket.ticket_number == m.group(1), Ticket.is_deleted.is_(False)))
            ).scalar_one_or_none()

    if matched_ticket:
        comment = TicketComment(
            ticket_id=matched_ticket.id,
            author_name=payload.from_name or payload.from_email,
            author_role_label="Email Reply",
            visibility="client_public",
            content=scrubbed.sanitized_text,
        )
        db.add(comment)
        db.add(
            EmailDeliveryLog(
                project_id=matched_ticket.project_id,
                ticket_id=matched_ticket.id,
                direction="inbound",
                event_type="email_reply_appended",
                message_id=payload.message_id.strip(),
                to_emails=[payload.to_email],
                cc_emails=[],
                subject=payload.subject,
                body_text=scrubbed.sanitized_text,
                status="ingested",
            )
        )
        await record_audit(
            db,
            actor=None,
            actor_name_override=payload.from_name or payload.from_email,
            actor_role_override="Inbound Email",
            action="ticket.email_reply",
            entity_type="ticket",
            entity_id=str(matched_ticket.id),
            project_id=matched_ticket.project_id,
            ticket_id=matched_ticket.id,
            ticket_serial_no=matched_ticket.serial_no,
            what_changed=f"Appended inbound email reply to #{matched_ticket.ticket_number}",
        )
        await db.commit()
        return {"status": "success", "action": "appended_to_thread", "ticket_number": matched_ticket.ticket_number}

    # Resolve target project (by explicit project_code, source mailbox, or first external project)
    target_project: Optional[Project] = None
    if payload.project_code:
        target_project = (
            await db.execute(select(Project).where(Project.code == payload.project_code.strip().upper()))
        ).scalar_one_or_none()
    if not target_project:
        mb = (
            await db.execute(select(SourceMailbox).where(SourceMailbox.mailbox_address == payload.to_email.strip().lower()))
        ).scalar_one_or_none()
        if mb and mb.project_id:
            target_project = (await db.execute(select(Project).where(Project.id == mb.project_id))).scalar_one_or_none()
    if not target_project:
        target_project = (
            await db.execute(select(Project).where(Project.space_type == "external").order_by(Project.created_at.asc()))
        ).scalars().first()
    if not target_project:
        raise HTTPException(status_code=400, detail="No target project configured for inbound email")

    open_status = (
        await db.execute(
            select(WorkflowStatus)
            .where(or_(WorkflowStatus.project_id == target_project.id, WorkflowStatus.project_id.is_(None)), WorkflowStatus.status == "active")
            .order_by(WorkflowStatus.sort_order.asc())
        )
    ).scalars().first()

    ticket_num = f"{target_project.code}-{secrets.randbelow(90000) + 10000}"
    ticket = Ticket(
        ticket_number=ticket_num,
        ticket_token=f"tk-{secrets.token_hex(6)}",
        project_id=target_project.id,
        status_id=open_status.id,
        severity="medium",  # Manual triage adjusts severity explicitly
        source="email",
        raised_by_perspective="client",
        subject=payload.subject.strip(),
        original_description=scrubbed.sanitized_text,
        raised_by_name=payload.from_name or payload.from_email,
        is_client_visible=True,
    )
    db.add(ticket)
    await db.flush()

    db.add(
        EmailDeliveryLog(
            project_id=target_project.id,
            ticket_id=ticket.id,
            direction="inbound",
            event_type="email_ticket_created",
            message_id=payload.message_id.strip(),
            to_emails=[payload.to_email],
            cc_emails=[],
            subject=payload.subject,
            body_text=scrubbed.sanitized_text,
            status="ingested",
        )
    )
    await record_audit(
        db,
        actor=None,
        actor_name_override=payload.from_name or payload.from_email,
        actor_role_override="Inbound Email",
        action="ticket.created_from_email",
        entity_type="ticket",
        entity_id=str(ticket.id),
        project_id=target_project.id,
        ticket_id=ticket.id,
        ticket_serial_no=ticket.serial_no,
        what_changed=f"Logged email ticket #{ticket.ticket_number} into {target_project.name} for manual triage",
    )
    await email_dispatcher.notify_ticket_event(
        db,
        ticket=ticket,
        event_type="new_feedback",
        headline="New Email Ticket Logged",
        intro=f"Inbound email from {payload.from_email} logged as #{ticket.ticket_number} in {target_project.name}.",
        extra_to=[payload.from_email],
    )
    await db.commit()
    return {
        "status": "success",
        "action": "ticket_created",
        "ticket_number": ticket.ticket_number,
        "redactions_applied": scrubbed.redaction_count,
    }
