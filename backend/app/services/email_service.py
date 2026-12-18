from __future__ import annotations
import hashlib
import logging
import smtplib
import ssl
import time
import uuid
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Any, Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import EmailDeliveryLog, EmailRoutingRule, Project, Ticket, User

logger = logging.getLogger("opsdesk.email")


class EmailDispatcher:
    def __init__(self) -> None:
        self._dedup_cache: Dict[str, float] = {}

    def get_provider_details(self) -> Dict[str, Any]:
        provider = settings.EMAIL_PROVIDER.lower()
        effective_host = settings.SMTP_HOST
        if provider == "gmail":
            effective_host = "smtp.gmail.com"
        elif provider in ["office365", "m365", "outlook"]:
            effective_host = "smtp.office365.com"
        elif provider == "sendgrid":
            effective_host = "smtp.sendgrid.net"

        has_creds = bool(settings.SMTP_USERNAME and settings.SMTP_PASSWORD)
        mode = "live_smtp" if (has_creds and provider not in ["console", "mock"]) else "mock_simulation"
        return {
            "provider": provider,
            "mode": mode,
            "enabled": settings.EMAIL_NOTIFICATIONS_ENABLED,
            "smtp_host": effective_host,
            "smtp_port": settings.SMTP_PORT,
            "use_tls": settings.SMTP_USE_TLS,
            "from_address": settings.EMAIL_FROM_ADDRESS,
            "from_name": settings.EMAIL_FROM_NAME,
            "has_credentials": has_creds,
            "frontend_base_url": settings.FRONTEND_BASE_URL,
        }

    def is_system_email(self, from_email: str, headers: Optional[Dict[str, Any]] = None) -> bool:
        if not from_email:
            return False
        clean_from = from_email.strip().lower()
        sys_from = (settings.EMAIL_FROM_ADDRESS or "").strip().lower()
        if sys_from and (clean_from == sys_from or sys_from in clean_from):
            return True
        if headers:
            for k, v in headers.items():
                kl = k.lower()
                vl = str(v).lower()
                if kl == "auto-submitted" and vl != "no":
                    return True
                if kl in ["x-opsdesk-application", "x-auto-response-suppress"]:
                    return True
        return False

    def _is_duplicate(self, seed: str) -> bool:
        now = time.time()
        expired = [k for k, exp in self._dedup_cache.items() if exp < now]
        for k in expired:
            del self._dedup_cache[k]
        key = hashlib.md5(seed.encode("utf-8")).hexdigest()
        if key in self._dedup_cache and self._dedup_cache[key] > now:
            return True
        self._dedup_cache[key] = now + settings.EMAIL_DEDUPLICATION_WINDOW_SECONDS
        return False

    def _build_mime(
        self,
        to_emails: List[str],
        cc_emails: List[str],
        subject: str,
        body_text: str,
        html_content: Optional[str] = None,
    ) -> MIMEMultipart:
        msg = MIMEMultipart("alternative")
        msg["From"] = f"{settings.EMAIL_FROM_NAME} <{settings.EMAIL_FROM_ADDRESS}>"
        msg["To"] = ", ".join(to_emails)
        if cc_emails:
            msg["Cc"] = ", ".join(cc_emails)
        msg["Subject"] = subject
        msg["X-Opsdesk-Application"] = "Opsdesk Dynamic Platform"
        msg["X-Auto-Response-Suppress"] = "All"
        msg["Auto-Submitted"] = "auto-generated"
        msg.attach(MIMEText(body_text, "plain", "utf-8"))
        if html_content:
            msg.attach(MIMEText(html_content, "html", "utf-8"))
        return msg

    def _render_html(self, headline: str, badge: str, ticket: Ticket, intro: str, cta_url: str) -> str:
        return f"""<!DOCTYPE html>
<html><body style="font-family:Inter,Arial,sans-serif;background:#F5EFE6;color:#2B1F17;padding:24px;">
  <div style="max-width:580px;margin:0 auto;background:#FCF9F4;border:1px solid #DFD3C3;border-radius:10px;overflow:hidden;">
    <div style="padding:18px 24px;background:#2C1E16;border-bottom:3px solid #8B5A2B;">
      <strong style="color:#FCF9F4;font-size:16px;">Opsdesk</strong>
      <span style="float:right;background:#8B5A2B;color:#FCF9F4;font-size:11px;padding:2px 8px;border-radius:999px;">{badge}</span>
    </div>
    <div style="padding:24px;">
      <h2 style="margin:0 0 10px 0;color:#2B1F17;font-size:18px;">{headline}</h2>
      <p style="margin:0 0 18px 0;color:#5C493C;font-size:14px;line-height:1.5;">{intro}</p>
      <div style="background:#EDE4D6;border:1px solid #DFD3C3;border-radius:8px;padding:12px 16px;margin-bottom:20px;font-size:13px;color:#2B1F17;">
        <div><strong>Ticket:</strong> #{ticket.ticket_number} (Sl #{ticket.serial_no})</div>
        <div><strong>Subject:</strong> {ticket.subject}</div>
        <div><strong>Severity:</strong> {ticket.severity.upper()}</div>
      </div>
      <a href="{cta_url}" style="display:inline-block;background:#8B5A2B;color:#FCF9F4;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:13px;font-weight:600;">Open in Opsdesk</a>
      <p style="margin:18px 0 0 0;font-size:11px;color:#857061;">
        Reply subaddress: <code>{settings.SUPPORT_EMAIL_LOCAL}+{ticket.ticket_token}@{settings.SUPPORT_DOMAIN}</code>
      </p>
    </div>
  </div>
</body></html>"""

    def send_sync_smtp(
        self,
        to_emails: List[str],
        cc_emails: List[str],
        subject: str,
        body_text: str,
        html_content: Optional[str] = None,
    ) -> tuple[str, int, Optional[str]]:
        provider_info = self.get_provider_details()
        if not settings.EMAIL_NOTIFICATIONS_ENABLED:
            return "disabled", 0, None
        if provider_info["mode"] == "mock_simulation":
            return "simulated", 1, None

        msg = self._build_mime(to_emails, cc_emails, subject, body_text, html_content)
        attempts = 0
        max_attempts = max(1, settings.EMAIL_RETRY_ATTEMPTS)
        last_error: Optional[str] = None
        while attempts < max_attempts:
            attempts += 1
            try:
                host = provider_info["smtp_host"]
                port = settings.SMTP_PORT
                if settings.SMTP_USE_SSL:
                    server = smtplib.SMTP_SSL(host, port, timeout=10)
                else:
                    server = smtplib.SMTP(host, port, timeout=10)
                    if settings.SMTP_USE_TLS:
                        server.starttls(context=ssl.create_default_context())
                if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
                    server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                server.send_message(msg)
                server.quit()
                return "sent", attempts, None
            except Exception as exc:
                last_error = str(exc)
                if attempts < max_attempts:
                    time.sleep(0.2 * attempts)
        return "failed", attempts, last_error

    async def dispatch_and_log(
        self,
        db: AsyncSession,
        *,
        project_id: Optional[uuid.UUID],
        ticket_id: Optional[uuid.UUID],
        event_type: str,
        to_emails: List[str],
        cc_emails: List[str],
        subject: str,
        body_text: str,
        html_content: Optional[str] = None,
        skip_dedup: bool = False,
    ) -> EmailDeliveryLog:
        clean_to = sorted({e.strip() for e in to_emails if e and "@" in e})
        clean_cc = sorted({e.strip() for e in cc_emails if e and "@" in e and e.strip() not in clean_to})

        if not clean_to:
            clean_to = [settings.EMAIL_FROM_ADDRESS]

        dedup_seed = f"{event_type}:{ticket_id}:{','.join(clean_to)}:{subject}"
        if not skip_dedup and self._is_duplicate(dedup_seed):
            log = EmailDeliveryLog(
                project_id=project_id,
                ticket_id=ticket_id,
                direction="outbound",
                event_type=event_type,
                to_emails=clean_to,
                cc_emails=clean_cc,
                subject=subject,
                body_text=body_text,
                status="deduplicated",
                attempts=0,
            )
            db.add(log)
            return log

        status_str, attempts, err = self.send_sync_smtp(clean_to, clean_cc, subject, body_text, html_content)
        log = EmailDeliveryLog(
            project_id=project_id,
            ticket_id=ticket_id,
            direction="outbound",
            event_type=event_type,
            to_emails=clean_to,
            cc_emails=clean_cc,
            subject=subject,
            body_text=body_text,
            status=status_str,
            error_message=err,
            attempts=attempts,
        )
        db.add(log)
        return log

    async def notify_ticket_event(
        self,
        db: AsyncSession,
        *,
        ticket: Ticket,
        event_type: str,  # new_feedback | status_change | assignment
        headline: str,
        intro: str,
        extra_to: Optional[List[str]] = None,
    ) -> Optional[EmailDeliveryLog]:
        """Resolves module/project EmailRoutingRule To & CC lists plus Action Owner (and backup if offline)."""
        rule_res = await db.execute(
            select(EmailRoutingRule).where(
                EmailRoutingRule.project_id == ticket.project_id,
                EmailRoutingRule.is_active.is_(True),
                EmailRoutingRule.module_id == ticket.module_id,
            )
        )
        rule = rule_res.scalar_one_or_none()
        if not rule:
            fallback_res = await db.execute(
                select(EmailRoutingRule).where(
                    EmailRoutingRule.project_id == ticket.project_id,
                    EmailRoutingRule.is_active.is_(True),
                    EmailRoutingRule.module_id.is_(None),
                )
            )
            rule = fallback_res.scalar_one_or_none()

        to_list: List[str] = list(extra_to or [])
        cc_list: List[str] = []

        if rule:
            if (
                (event_type == "new_feedback" and rule.notify_on_new_feedback)
                or (event_type == "status_change" and rule.notify_on_status_change)
                or (event_type == "assignment" and rule.notify_on_assignment)
            ):
                to_list.extend(rule.to_emails or [])
                cc_list.extend(rule.cc_emails or [])

        if ticket.action_owner_id:
            owner_res = await db.execute(select(User).where(User.id == ticket.action_owner_id))
            owner = owner_res.scalar_one_or_none()
            if owner:
                to_list.append(owner.email)
                if owner.availability in ("offline", "on_leave") and owner.backup_assignee_id:
                    b_res = await db.execute(select(User).where(User.id == owner.backup_assignee_id))
                    backup = b_res.scalar_one_or_none()
                    if backup:
                        cc_list.append(backup.email)

        if not to_list and not cc_list:
            return None

        proj_res = await db.execute(select(Project.code).where(Project.id == ticket.project_id))
        proj_code = proj_res.scalar_one_or_none() or "PRJ"
        cta_url = f"{settings.FRONTEND_BASE_URL}/tickets/{ticket.ticket_number}"
        subject = f"[{proj_code}] #{ticket.ticket_number} ({ticket.severity.upper()}): {ticket.subject}"
        html = self._render_html(headline, event_type.replace("_", " ").title(), ticket, intro, cta_url)
        return await self.dispatch_and_log(
            db,
            project_id=ticket.project_id,
            ticket_id=ticket.id,
            event_type=event_type,
            to_emails=to_list,
            cc_emails=cc_list,
            subject=subject,
            body_text=f"{intro}\n\nTicket: #{ticket.ticket_number}\nSubject: {ticket.subject}\nOpen: {cta_url}",
            html_content=html,
        )


email_dispatcher = EmailDispatcher()
