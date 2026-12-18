from __future__ import annotations
import datetime
import logging

from arq.connections import RedisSettings
from arq.cron import cron
from sqlalchemy import or_, select

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models import Ticket, WorkflowStatus
from app.services.audit_service import record_audit
from app.services.email_service import email_dispatcher

logger = logging.getLogger("opsdesk.worker")


async def auto_close_released_tickets(ctx) -> int:
    """
    Evaluates WorkflowStatus.auto_close_hours (e.g., Released -> Closed @ 72h)
    and automatically transitions eligible tickets in the background.
    """
    transitioned = 0
    now = datetime.datetime.now(datetime.timezone.utc)
    async with AsyncSessionLocal() as db:
        auto_statuses = (
            await db.execute(
                select(WorkflowStatus).where(
                    WorkflowStatus.auto_close_hours.is_not(None),
                    WorkflowStatus.auto_target_status_name.is_not(None),
                    WorkflowStatus.status == "active",
                )
            )
        ).scalars().all()

        for src_status in auto_statuses:
            cutoff = now - datetime.timedelta(hours=src_status.auto_close_hours or 72)
            target_status = (
                await db.execute(
                    select(WorkflowStatus)
                    .where(
                        WorkflowStatus.name == src_status.auto_target_status_name,
                        or_(WorkflowStatus.project_id == src_status.project_id, WorkflowStatus.project_id.is_(None)),
                    )
                    .order_by(WorkflowStatus.project_id.desc().nullslast())
                )
            ).scalars().first()
            if not target_status:
                continue

            tickets = (
                await db.execute(
                    select(Ticket).where(
                        Ticket.status_id == src_status.id,
                        Ticket.status_changed_at <= cutoff,
                        Ticket.is_deleted.is_(False),
                    )
                )
            ).scalars().all()

            for t in tickets:
                t.status_id = target_status.id
                t.status_changed_at = now
                transitioned += 1
                await record_audit(
                    db,
                    actor=None,
                    actor_name_override="ARQ Automation",
                    actor_role_override="Background Worker",
                    action="ticket.auto_closed",
                    entity_type="ticket",
                    entity_id=str(t.id),
                    project_id=t.project_id,
                    ticket_id=t.id,
                    ticket_serial_no=t.serial_no,
                    what_changed=f"Auto-updated #{t.ticket_number}: {src_status.name} -> {target_status.name} after {src_status.auto_close_hours}h",
                )
                await email_dispatcher.notify_ticket_event(
                    db,
                    ticket=t,
                    event_type="status_change",
                    headline=f"Ticket Auto-Closed ({target_status.name})",
                    intro=f"#{t.ticket_number} automatically moved from '{src_status.name}' to '{target_status.name}' after {src_status.auto_close_hours} hours.",
                )

        if transitioned > 0:
            await db.commit()
    logger.info("auto_close_released_tickets completed: %s transitioned", transitioned)
    return transitioned


class WorkerSettings:
    redis_settings = RedisSettings.from_dsn(settings.REDIS_URL)
    cron_jobs = [cron(auto_close_released_tickets, minute={0, 15, 30, 45})]
