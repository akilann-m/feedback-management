from __future__ import annotations
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import check_project_permission, get_current_user, require_permission
from app.db.session import get_db
from app.models import EmailDeliveryLog, EmailRoutingRule, Project, ProjectModule, SourceMailbox, User
from app.services.audit_service import record_audit
from app.services.email_service import email_dispatcher

router = APIRouter(tags=["Email Management & Delivery Log"])


class EmailRouteUpsert(BaseModel):
    module_id: Optional[uuid.UUID] = None
    leader_user_id: Optional[uuid.UUID] = None
    leader_name: str = Field(..., min_length=1)
    to_emails: List[str] = Field(default_factory=list)
    cc_emails: List[str] = Field(default_factory=list)
    notify_on_new_feedback: bool = True
    notify_on_status_change: bool = True
    notify_on_assignment: bool = True
    is_active: bool = True


class MailboxSetupPayload(BaseModel):
    project_id: Optional[uuid.UUID] = None
    provider: str = "gmail_oauth"
    mailbox_address: str
    polling_interval_seconds: int = Field(60, ge=15, le=3600)
    is_active: bool = True


class TestEmailPayload(BaseModel):
    to_email: str
    subject: Optional[str] = None
    body: Optional[str] = None


@router.get("/projects/{project_id}/email-routes")
async def list_project_email_routes(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = (await db.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    await check_project_permission(db, user, proj, "email_route:manage")

    rows = (
        await db.execute(
            select(EmailRoutingRule, ProjectModule)
            .outerjoin(ProjectModule, EmailRoutingRule.module_id == ProjectModule.id)
            .where(EmailRoutingRule.project_id == proj.id)
            .order_by(ProjectModule.name.asc())
        )
    ).all()

    return {
        "data": [
            {
                "id": str(r.id),
                "project_id": str(r.project_id),
                "module_id": str(r.module_id) if r.module_id else None,
                "module_name": m.name if m else "Project Default",
                "leader_user_id": str(r.leader_user_id) if r.leader_user_id else None,
                "leader_name": r.leader_name,
                "to_emails": r.to_emails,
                "cc_emails": r.cc_emails,
                "notify_on_new_feedback": r.notify_on_new_feedback,
                "notify_on_status_change": r.notify_on_status_change,
                "notify_on_assignment": r.notify_on_assignment,
                "is_active": r.is_active,
            }
            for r, m in rows
        ]
    }


@router.put("/projects/{project_id}/email-routes")
async def upsert_project_email_route(
    project_id: uuid.UUID,
    payload: EmailRouteUpsert,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = (await db.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    await check_project_permission(db, user, proj, "email_route:manage")

    stmt = select(EmailRoutingRule).where(EmailRoutingRule.project_id == proj.id)
    if payload.module_id:
        stmt = stmt.where(EmailRoutingRule.module_id == payload.module_id)
    else:
        stmt = stmt.where(EmailRoutingRule.module_id.is_(None))
    existing = (await db.execute(stmt)).scalar_one_or_none()

    clean_to = [e.strip() for e in payload.to_emails if e.strip()]
    clean_cc = [e.strip() for e in payload.cc_emails if e.strip()]

    if existing:
        existing.leader_user_id = payload.leader_user_id
        existing.leader_name = payload.leader_name.strip()
        existing.to_emails = clean_to
        existing.cc_emails = clean_cc
        existing.notify_on_new_feedback = payload.notify_on_new_feedback
        existing.notify_on_status_change = payload.notify_on_status_change
        existing.notify_on_assignment = payload.notify_on_assignment
        existing.is_active = payload.is_active
        rule_id = existing.id
    else:
        rule = EmailRoutingRule(
            project_id=proj.id,
            module_id=payload.module_id,
            leader_user_id=payload.leader_user_id,
            leader_name=payload.leader_name.strip(),
            to_emails=clean_to,
            cc_emails=clean_cc,
            notify_on_new_feedback=payload.notify_on_new_feedback,
            notify_on_status_change=payload.notify_on_status_change,
            notify_on_assignment=payload.notify_on_assignment,
            is_active=payload.is_active,
        )
        db.add(rule)
        await db.flush()
        rule_id = rule.id

    await record_audit(
        db,
        actor=user,
        action="email_route.saved",
        entity_type="email_routing_rule",
        entity_id=str(rule_id),
        project_id=proj.id,
        what_changed=f"Saved email route for leader '{payload.leader_name}' ({len(clean_to)} To, {len(clean_cc)} CC)",
    )
    await db.commit()
    return {"status": "success", "id": str(rule_id)}


@router.delete("/projects/{project_id}/email-routes/{rule_id}")
async def delete_project_email_route(
    project_id: uuid.UUID,
    rule_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = (await db.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    await check_project_permission(db, user, proj, "email_route:manage")

    rule = (
        await db.execute(
            select(EmailRoutingRule).where(EmailRoutingRule.id == rule_id, EmailRoutingRule.project_id == proj.id)
        )
    ).scalar_one_or_none()
    if not rule:
        raise HTTPException(status_code=404, detail="Email route not found")

    leader = rule.leader_name
    await db.delete(rule)
    await record_audit(
        db,
        actor=user,
        action="email_route.deleted",
        entity_type="email_routing_rule",
        entity_id=str(rule_id),
        project_id=proj.id,
        what_changed=f"Deleted email route for leader '{leader}'",
    )
    await db.commit()
    return {"status": "success"}


@router.get("/notifications/provider")
async def get_provider_status(_: User = Depends(get_current_user)):
    return {"status": "success", "provider": email_dispatcher.get_provider_details()}


@router.get("/notifications/mailboxes")
async def list_source_mailboxes(
    _: User = Depends(require_permission("email_route:manage")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(SourceMailbox).order_by(SourceMailbox.mailbox_address.asc()))).scalars().all()
    return {
        "data": [
            {
                "id": str(m.id),
                "project_id": str(m.project_id) if m.project_id else None,
                "provider": m.provider,
                "mailbox_address": m.mailbox_address,
                "polling_interval_seconds": m.polling_interval_seconds,
                "is_active": m.is_active,
                "last_sync_at": m.last_sync_at.isoformat() if m.last_sync_at else None,
                "last_sync_status": m.last_sync_status,
            }
            for m in rows
        ]
    }


@router.post("/notifications/mailboxes")
async def upsert_source_mailbox(
    payload: MailboxSetupPayload,
    actor: User = Depends(require_permission("email_route:manage")),
    db: AsyncSession = Depends(get_db),
):
    addr = payload.mailbox_address.strip().lower()
    existing = (await db.execute(select(SourceMailbox).where(SourceMailbox.mailbox_address == addr))).scalar_one_or_none()
    if existing:
        existing.project_id = payload.project_id
        existing.provider = payload.provider
        existing.polling_interval_seconds = payload.polling_interval_seconds
        existing.is_active = payload.is_active
    else:
        db.add(
            SourceMailbox(
                project_id=payload.project_id,
                provider=payload.provider,
                mailbox_address=addr,
                polling_interval_seconds=payload.polling_interval_seconds,
                is_active=payload.is_active,
            )
        )
    await record_audit(
        db,
        actor=actor,
        action="mailbox.configured",
        entity_type="source_mailbox",
        entity_id=addr,
        what_changed=f"Configured source mailbox {addr} ({payload.provider})",
    )
    await db.commit()
    return {"status": "success"}


@router.delete("/notifications/mailboxes/{mailbox_id}")
async def delete_source_mailbox(
    mailbox_id: uuid.UUID,
    actor: User = Depends(require_permission("email_route:manage")),
    db: AsyncSession = Depends(get_db),
):
    mb = (await db.execute(select(SourceMailbox).where(SourceMailbox.id == mailbox_id))).scalar_one_or_none()
    if not mb:
        raise HTTPException(status_code=404, detail="Source mailbox not found")

    addr = mb.mailbox_address
    await db.delete(mb)
    await record_audit(
        db,
        actor=actor,
        action="mailbox.deleted",
        entity_type="source_mailbox",
        entity_id=str(mailbox_id),
        what_changed=f"Deleted source mailbox {addr}",
    )
    await db.commit()
    return {"status": "success"}


@router.post("/notifications/test-email")
async def send_test_email(
    payload: TestEmailPayload,
    actor: User = Depends(require_permission("email_route:manage")),
    db: AsyncSession = Depends(get_db),
):
    log = await email_dispatcher.dispatch_and_log(
        db,
        project_id=None,
        ticket_id=None,
        event_type="test_verification",
        to_emails=[payload.to_email],
        cc_emails=[],
        subject=payload.subject or "[Opsdesk] Outbound Email Test",
        body_text=payload.body or "Outbound email delivery verification from Opsdesk.",
        skip_dedup=True,
    )
    await db.commit()
    return {"status": "success", "delivery_status": log.status, "log_id": str(log.id)}


@router.get("/notifications/email-logs")
async def list_email_logs(
    project_id: Optional[uuid.UUID] = Query(None),
    status_filter: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    _: User = Depends(require_permission("email_log:view")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(EmailDeliveryLog)
    if project_id:
        stmt = stmt.where(EmailDeliveryLog.project_id == project_id)
    if status_filter:
        stmt = stmt.where(EmailDeliveryLog.status == status_filter)
    rows = (await db.execute(stmt.order_by(desc(EmailDeliveryLog.created_at)).limit(limit))).scalars().all()
    return {
        "data": [
            {
                "id": str(r.id),
                "project_id": str(r.project_id) if r.project_id else None,
                "ticket_id": str(r.ticket_id) if r.ticket_id else None,
                "direction": r.direction,
                "event_type": r.event_type,
                "to_emails": r.to_emails,
                "cc_emails": r.cc_emails,
                "subject": r.subject,
                "status": r.status,
                "error_message": r.error_message,
                "attempts": r.attempts,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    }


@router.post("/notifications/email-logs/{log_id}/retry")
async def retry_email_log(
    log_id: uuid.UUID,
    actor: User = Depends(require_permission("email_log:view")),
    db: AsyncSession = Depends(get_db),
):
    orig = (await db.execute(select(EmailDeliveryLog).where(EmailDeliveryLog.id == log_id))).scalar_one_or_none()
    if not orig:
        raise HTTPException(status_code=404, detail="Email log not found")

    retried = await email_dispatcher.dispatch_and_log(
        db,
        project_id=orig.project_id,
        ticket_id=orig.ticket_id,
        event_type=f"retry:{orig.event_type}",
        to_emails=orig.to_emails,
        cc_emails=orig.cc_emails,
        subject=orig.subject,
        body_text=orig.body_text,
        skip_dedup=True,
    )
    await record_audit(
        db,
        actor=actor,
        action="email.retried",
        entity_type="email_delivery_log",
        entity_id=str(orig.id),
        project_id=orig.project_id,
        what_changed=f"Retried email '{orig.subject}' -> {retried.status}",
    )
    await db.commit()
    return {"status": "success", "delivery_status": retried.status, "new_log_id": str(retried.id)}
