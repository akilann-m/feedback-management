import smtplib
import ssl
import time
import hashlib
import logging
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import List, Dict, Any, Optional

from app.core.config import settings
from app.seed import DATA_STORE, get_teammate_by_name, get_teammate_by_id, get_backup_teammate

logger = logging.getLogger("opsdesk.email_notifications")

class EmailService:
    def __init__(self):
        self.outbox: List[Dict[str, Any]] = []
        self._dedup_cache: Dict[str, float] = {}

    def get_provider_details(self) -> Dict[str, Any]:
        """Returns safe provider metadata without leaking secrets."""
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
            "deduplication_window_sec": settings.EMAIL_DEDUPLICATION_WINDOW_SECONDS,
            "total_sent_or_logged": len(self.outbox)
        }

    def generate_direct_link(self, ticket_number: str) -> str:
        """Constructs direct deep link to the complaint ticket."""
        return f"{settings.FRONTEND_BASE_URL}?ticket={ticket_number}"

    def _clean_expired_dedup(self):
        """Purges expired deduplication hashes."""
        now = time.time()
        expired = [k for k, exp in self._dedup_cache.items() if exp < now]
        for k in expired:
            del self._dedup_cache[k]

    def _is_duplicate(self, dedup_key: str) -> bool:
        """Checks if the event was already dispatched recently."""
        self._clean_expired_dedup()
        now = time.time()
        if dedup_key in self._dedup_cache:
            if self._dedup_cache[dedup_key] > now:
                return True
        self._dedup_cache[dedup_key] = now + settings.EMAIL_DEDUPLICATION_WINDOW_SECONDS
        return False

    def is_system_email(self, from_email: str, headers: Optional[Dict[str, Any]] = None) -> bool:
        """Anti-loop check: returns True if message originated from the application or automated agents."""
        if not from_email:
            return False
        clean_from = from_email.strip().lower()
        sys_from = (settings.EMAIL_FROM_ADDRESS or "").strip().lower()
        if sys_from and (clean_from == sys_from or sys_from in clean_from):
            return True
        if headers:
            for k, v in headers.items():
                k_lower = k.lower()
                v_lower = str(v).lower()
                if k_lower in ["auto-submitted"] and v_lower != "no":
                    return True
                if k_lower in ["x-opsdesk-application", "x-auto-response-suppress"]:
                    return True
        return False

    def build_mime_message(
        self,
        to_email: str,
        subject: str,
        text_content: str,
        html_content: Optional[str] = None,
        cc_recipients: Optional[List[str]] = None
    ) -> MIMEMultipart:
        """Constructs standards-compliant MIME multipart message with anti-loop headers."""
        msg = MIMEMultipart("alternative")
        msg["From"] = f"{settings.EMAIL_FROM_NAME} <{settings.EMAIL_FROM_ADDRESS}>"
        msg["To"] = to_email
        if cc_recipients:
            msg["Cc"] = ", ".join(cc_recipients)
        msg["Subject"] = subject
        msg["X-Opsdesk-Application"] = "Opsdesk Complaint Management"
        msg["X-Auto-Response-Suppress"] = "All"
        msg["Auto-Submitted"] = "auto-generated"

        part1 = MIMEText(text_content, "plain", "utf-8")
        msg.attach(part1)

        if html_content:
            part2 = MIMEText(html_content, "html", "utf-8")
            msg.attach(part2)

        return msg

    def send_email(
        self,
        to_email: str,
        subject: str,
        text_content: Optional[str] = None,
        html_content: Optional[str] = None,
        event_type: str = "general",
        ticket_id: Optional[str] = None,
        skip_dedup: bool = False,
        cc_recipients: Optional[List[str]] = None,
        body: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Dispatches an email or records it to outbox if in mock/simulation mode.
        Handles deduplication, CC recipients, retry loop, and logging.
        """
        if not text_content and body:
            text_content = body
        text_content = text_content or ""
        if not settings.EMAIL_NOTIFICATIONS_ENABLED:
            logger.info(f"[Email Disabled] Skipping notification to {to_email}: {subject}")
            return {
                "status": "disabled",
                "to": to_email,
                "subject": subject,
                "delivered": False
            }

        # Deduplication check
        dedup_seed = f"{event_type}:{ticket_id or 'none'}:{to_email}:{subject}"
        dedup_key = hashlib.md5(dedup_seed.encode("utf-8")).hexdigest()
        if not skip_dedup and self._is_duplicate(dedup_key):
            logger.info(f"[Email Deduplicated] Suppressing duplicate {event_type} to {to_email}")
            return {
                "status": "deduplicated",
                "to": to_email,
                "subject": subject,
                "delivered": False,
                "dedup_key": dedup_key
            }

        outbox_entry = {
            "id": f"msg-{int(time.time()*1000)}-{len(self.outbox)+1}",
            "to": to_email,
            "cc": cc_recipients or [],
            "subject": subject,
            "text": text_content,
            "html": html_content,
            "event_type": event_type,
            "ticket_id": ticket_id,
            "timestamp": time.time(),
            "created_at": time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime()),
            "status": "pending"
        }

        provider_info = self.get_provider_details()

        # If mock mode or credentials not configured -> Mock/Local simulation
        if provider_info["mode"] == "mock_simulation":
            outbox_entry["status"] = "simulated"
            outbox_entry["provider"] = provider_info["provider"]
            self.outbox.insert(0, outbox_entry)
            logger.info(f"[Email Simulated] To: {to_email} | Subject: {subject} | Event: {event_type}")
            return {
                "status": "simulated",
                "delivered": True,
                "mode": "mock",
                "to": to_email,
                "subject": subject,
                "id": outbox_entry["id"]
            }

        # Real SMTP Delivery with retry loop
        attempts = 0
        max_attempts = max(1, settings.EMAIL_RETRY_ATTEMPTS)
        last_error = None

        msg = self.build_mime_message(to_email, subject, text_content, html_content)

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
                        context = ssl.create_default_context()
                        server.starttls(context=context)

                if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
                    server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)

                server.send_message(msg)
                server.quit()

                outbox_entry["status"] = "sent"
                outbox_entry["attempts"] = attempts
                self.outbox.insert(0, outbox_entry)
                logger.info(f"[Email Sent] Successfully delivered to {to_email}: {subject}")
                return {
                    "status": "sent",
                    "delivered": True,
                    "attempts": attempts,
                    "to": to_email,
                    "id": outbox_entry["id"]
                }
            except Exception as exc:
                last_error = str(exc)
                logger.warning(f"[Email Retry {attempts}/{max_attempts}] Failed delivering to {to_email}: {last_error}")
                if attempts < max_attempts:
                    time.sleep(0.3 * (2 ** attempts))

        outbox_entry["status"] = "failed"
        outbox_entry["error"] = last_error
        self.outbox.insert(0, outbox_entry)
        return {
            "status": "failed",
            "delivered": False,
            "error": last_error,
            "attempts": attempts,
            "to": to_email
        }

    # =========================================================================
    # High-Level Notification Templates & Workflows
    # =========================================================================

    def _render_html(
        self,
        headline: str,
        badge_label: str,
        badge_color: str,
        ticket: Dict[str, Any],
        body_intro: str,
        details: List[tuple],
        cta_text: str,
        cta_link: str
    ) -> str:
        """Renders an Opsdesk 'Quiet Craft' branded HTML email."""
        details_rows = "".join([
            f"""
            <tr>
              <td style="padding: 7px 0; font-size: 13px; color: #64748b; font-weight: 500; width: 140px;">{k}</td>
              <td style="padding: 7px 0; font-size: 13px; color: #0f172a; font-weight: 600;">{v}</td>
            </tr>
            """
            for k, v in details
        ])

        token = ticket.get("ticket_token", "")
        reply_notice = f"support+{token}@{settings.SUPPORT_DOMAIN}" if token else f"support@{settings.SUPPORT_DOMAIN}"

        return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>{headline}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table width="100%" max-width="580" style="max-width: 580px; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          <!-- Header -->
          <tr>
            <td style="padding: 24px 28px; background-color: #0f172a; border-bottom: 2px solid #2563eb;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <span style="font-size: 18px; font-weight: 700; color: #ffffff; letter-spacing: -0.025em;">Opsdesk</span>
                    <span style="font-size: 11px; background-color: rgba(255,255,255,0.15); color: #cbd5e1; padding: 2px 8px; border-radius: 9999px; margin-left: 8px; font-weight: 600;">Complaint Operations</span>
                  </td>
                  <td align="right">
                    <span style="background-color: {badge_color}; color: #ffffff; font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.05em;">{badge_label}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding: 28px;">
              <h2 style="margin: 0 0 12px 0; font-size: 20px; font-weight: 600; color: #0f172a; letter-spacing: -0.02em;">{headline}</h2>
              <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #475569;">{body_intro}</p>
              
              <!-- Ticket Details Box -->
              <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px 20px; margin-bottom: 24px;">
                {details_rows}
              </table>

              <!-- CTA Button -->
              <table cellpadding="0" cellspacing="0" style="margin-bottom: 24px;">
                <tr>
                  <td align="center" style="border-radius: 6px; background-color: #2563eb;">
                    <a href="{cta_link}" target="_blank" style="display: inline-block; padding: 11px 22px; font-size: 13px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 6px;">{cta_text} &rarr;</a>
                  </td>
                </tr>
              </table>

              <p style="margin: 0; font-size: 12px; color: #94a3b8; line-height: 1.5;">
                Or copy and paste this direct link into your browser:<br>
                <a href="{cta_link}" style="color: #2563eb; word-break: break-all;">{cta_link}</a>
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding: 16px 28px; background-color: #f1f5f9; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; line-height: 1.5;">
              <strong>Subaddressed Threading:</strong> Inbound replies sent to <code>{reply_notice}</code> are automatically ingested into this case.<br>
              &copy; 2026 Opsdesk Enterprise Security & Complaint Management. All rights reserved.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

    def notify_complaint_registered(
        self,
        ticket: Dict[str, Any],
        complainant_email: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        Sends notifications for newly registered complaint:
        1. Complainant receipt acknowledgment with ticket token.
        2. Assignee / Lead dispatch notification with direct link.
        """
        results = []
        ticket_num = ticket.get("ticket_number", "TCK-UNKNOWN")
        direct_link = self.generate_direct_link(ticket_num)

        # 1. Complainant Acknowledgment
        client_contact = ticket.get("client_contact", "Valued Client")
        target_client_email = complainant_email or f"{client_contact.lower().replace(' ', '.')}@example.com"
        subject_client = f"[Received] #{ticket_num}: {ticket.get('subject')}"
        intro_client = f"Hello {client_contact}, we have registered your complaint and our operations team has begun triage."
        text_client = (
            f"Hello {client_contact},\n\n"
            f"We have received your complaint regarding: '{ticket.get('subject')}'.\n"
            f"Ticket ID: #{ticket_num}\n"
            f"Priority: {ticket.get('priority', 'normal').upper()}\n"
            f"Category: {ticket.get('category', 'General')}\n"
            f"Target SLA: {ticket.get('sla_due_label', 'Standard')}\n\n"
            f"Direct Portal Link: {direct_link}\n\n"
            f"You can reply directly to this email to provide updates or attachments."
        )
        html_client = self._render_html(
            headline="Complaint Registration Confirmed",
            badge_label=ticket.get("priority", "normal"),
            badge_color="#dc2626" if ticket.get("priority") == "urgent" else "#2563eb",
            ticket=ticket,
            body_intro=intro_client,
            details=[
                ("Ticket Number", f"#{ticket_num}"),
                ("Subject", ticket.get("subject", "")),
                ("Assigned Specialist", ticket.get("assignee_name", "Unassigned")),
                ("SLA Commitment", ticket.get("sla_due_label", "Standard")),
            ],
            cta_text="View Complaint Status",
            cta_link=direct_link
        )
        res_client = self.send_email(
            to_email=target_client_email,
            subject=subject_client,
            text_content=text_client,
            html_content=html_client,
            event_type="complaint_registered_complainant",
            ticket_id=ticket_num
        )
        results.append(res_client)

        # 2. Dispatch Alert to Assigned Teammate
        assignee_name = ticket.get("assignee_name")
        teammate = get_teammate_by_name(assignee_name) if assignee_name else None
        assignee_email = teammate.get("email") if teammate else f"{assignee_name.lower()}@opsdesk.internal"

        subject_team = f"[New Case] #{ticket_num} assigned to you: {ticket.get('subject')}"
        intro_team = f"A new complaint has been filed by {ticket.get('client', 'Client')} and dispatched to you."
        text_team = (
            f"New complaint assigned:\n\n"
            f"Ticket: #{ticket_num}\n"
            f"Subject: {ticket.get('subject')}\n"
            f"Client: {ticket.get('client')} ({ticket.get('client_contact')})\n"
            f"Priority: {ticket.get('priority', 'normal').upper()}\n"
            f"SLA Remaining: {ticket.get('sla_due_label', 'N/A')}\n\n"
            f"Direct Link: {direct_link}"
        )
        html_team = self._render_html(
            headline="New Complaint Dispatched",
            badge_label=ticket.get("priority", "normal"),
            badge_color="#dc2626" if ticket.get("priority") == "urgent" else "#10b981",
            ticket=ticket,
            body_intro=intro_team,
            details=[
                ("Ticket Number", f"#{ticket_num}"),
                ("Client", ticket.get("client", "N/A")),
                ("Contact", ticket.get("client_contact", "N/A")),
                ("Priority", ticket.get("priority", "normal").upper()),
                ("Category", ticket.get("category", "General")),
            ],
            cta_text="Open in Opsdesk",
            cta_link=direct_link
        )
        res_team = self.send_email(
            to_email=assignee_email,
            subject=subject_team,
            text_content=text_team,
            html_content=html_team,
            event_type="complaint_dispatched_assignee",
            ticket_id=ticket_num
        )
        results.append(res_team)

        return results

    def notify_complaint_assigned(
        self,
        ticket: Dict[str, Any],
        assignee_email: str,
        previous_assignee_email: Optional[str] = None,
        cc_recipients: Optional[List[str]] = None,
        handover_notes: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        Sends assignment or reassignment notification to teammates.
        Includes direct complaint link, CC watchers, and automatic backup alert if assignee is unavailable.
        """
        results = []
        ticket_num = ticket.get("ticket_number", "TCK-UNKNOWN")
        direct_link = self.generate_direct_link(ticket_num)
        assignee_name = ticket.get("assignee_name", "Specialist")

        is_reassignment = bool(previous_assignee_email and previous_assignee_email != assignee_email)
        headline = "Complaint Reassigned to You" if is_reassignment else "Complaint Assigned to You"
        subject = f"[{'Reassigned' if is_reassignment else 'Assigned'}] #{ticket_num}: {ticket.get('subject')}"
        intro = f"Complaint #{ticket_num} has been assigned to you by the operations coordinator."
        if handover_notes:
            intro += f"<br><br><strong>Handover Notes:</strong> {handover_notes}"

        text_content = (
            f"Hello {assignee_name},\n\n"
            f"{intro}\n\n"
            f"Ticket: #{ticket_num}\n"
            f"Subject: {ticket.get('subject')}\n"
            f"Client: {ticket.get('client')}\n"
            f"Priority: {ticket.get('priority', 'normal').upper()}\n\n"
            f"Direct Link: {direct_link}\n"
        )
        html_content = self._render_html(
            headline=headline,
            badge_label=ticket.get("priority", "normal"),
            badge_color="#3b82f6",
            ticket=ticket,
            body_intro=intro,
            details=[
                ("Ticket Number", f"#{ticket_num}"),
                ("Subject", ticket.get("subject", "")),
                ("Client", ticket.get("client", "")),
                ("Current Status", ticket.get("status", "assigned")),
                ("SLA Remaining", ticket.get("sla_due_label", "Standard")),
            ],
            cta_text="Inspect & Take Ownership",
            cta_link=direct_link
        )

        res_new = self.send_email(
            to_email=assignee_email,
            subject=subject,
            text_content=text_content,
            html_content=html_content,
            event_type="complaint_reassigned" if is_reassignment else "complaint_assigned",
            ticket_id=ticket_num,
            cc_recipients=cc_recipients
        )
        results.append(res_new)

        # Notify previous assignee of handoff if reassigning
        if is_reassignment and previous_assignee_email:
            prev_subject = f"[Handover Complete] #{ticket_num} transferred to {assignee_name}"
            prev_intro = f"Ticket #{ticket_num} has been transferred from your queue to {assignee_name}."
            if handover_notes:
                prev_intro += f"<br><br><strong>Handover Notes:</strong> {handover_notes}"
            prev_text = f"{prev_intro}\nDirect Link: {direct_link}"
            prev_html = self._render_html(
                headline="Shift/Handover Transfer",
                badge_label="Transferred",
                badge_color="#64748b",
                ticket=ticket,
                body_intro=prev_intro,
                details=[
                    ("Ticket Number", f"#{ticket_num}"),
                    ("Transferred To", assignee_name),
                    ("New Status", ticket.get("status", "assigned")),
                ],
                cta_text="View Ticket Audit Log",
                cta_link=direct_link
            )
            res_prev = self.send_email(
                to_email=previous_assignee_email,
                subject=prev_subject,
                text_content=prev_text,
                html_content=prev_html,
                event_type="complaint_handover_previous",
                ticket_id=ticket_num
            )
            results.append(res_prev)

        # Check if assignee is currently unavailable (e.g. offline, on leave, on break)
        assignee_member = get_teammate_by_name(assignee_name)
        if assignee_member and assignee_member.get("availability") in ["offline", "on_leave"]:
            backup_member = get_backup_teammate(assignee_member["id"])
            if backup_member and backup_member.get("email") and backup_member["email"] != assignee_email:
                backup_subject = f"[Absence Coverage Alert] #{ticket_num} assigned to {assignee_name} (Currently {assignee_member.get('availability', 'offline').title()})"
                backup_intro = (
                    f"Ticket #{ticket_num} has been assigned to {assignee_name}, who is currently {assignee_member.get('availability')}. "
                    f"As designated backup specialist, please monitor this incident."
                )
                backup_text = f"{backup_intro}\n\nTicket: #{ticket_num}\nSubject: {ticket.get('subject')}\nDirect Link: {direct_link}\n"
                backup_html = self._render_html(
                    headline="Absence Coverage Dispatched",
                    badge_label="Backup Coverage",
                    badge_color="#f59e0b",
                    ticket=ticket,
                    body_intro=backup_intro,
                    details=[
                        ("Ticket Number", f"#{ticket_num}"),
                        ("Primary Assignee", f"{assignee_name} ({assignee_member.get('availability')})"),
                        ("Backup Role", f"{backup_member['name']} ({backup_member['role']})"),
                        ("Priority", ticket.get("priority", "normal").upper()),
                    ],
                    cta_text="Inspect Coverage Case",
                    cta_link=direct_link
                )
                res_backup = self.send_email(
                    to_email=backup_member["email"],
                    subject=backup_subject,
                    text_content=backup_text,
                    html_content=backup_html,
                    event_type="absence_coverage_alert",
                    ticket_id=ticket_num
                )
                results.append(res_backup)

        # Notify any additional CC recipients (shared watchers)
        all_cc = list(set((cc_recipients or []) + ticket.get("notification_recipients", [])))
        for cc_email in all_cc:
            if cc_email and cc_email not in [assignee_email, previous_assignee_email]:
                cc_subject = f"[Watch Alert] #{ticket_num} assigned to {assignee_name}: {ticket.get('subject')}"
                cc_intro = f"You are receiving this update as a shared notification watcher on #{ticket_num}."
                res_cc = self.send_email(
                    to_email=cc_email,
                    subject=cc_subject,
                    text_content=f"{cc_intro}\n\nDirect Link: {direct_link}\n",
                    html_content=self._render_html(
                        headline="Shared Notification",
                        badge_label="Watcher",
                        badge_color="#475569",
                        ticket=ticket,
                        body_intro=cc_intro,
                        details=[
                            ("Ticket Number", f"#{ticket_num}"),
                            ("Assignee", assignee_name),
                            ("Priority", ticket.get("priority", "normal").upper()),
                        ],
                        cta_text="View Ticket",
                        cta_link=direct_link
                    ),
                    event_type="watcher_notification",
                    ticket_id=ticket_num
                )
                results.append(res_cc)

        return results

    def notify_status_changed(
        self,
        ticket: Dict[str, Any],
        old_status: str,
        new_status: str,
        recipient_emails: Optional[List[str]] = None
    ) -> List[Dict[str, Any]]:
        """Sends status change notification (in_progress, pending_client, etc.)."""
        results = []
        ticket_num = ticket.get("ticket_number", "TCK-UNKNOWN")
        direct_link = self.generate_direct_link(ticket_num)

        if not recipient_emails:
            # Fallback to assignee and client
            teammate = get_teammate_by_name(ticket.get("assignee_name"))
            recipient_emails = []
            if teammate and teammate.get("email"):
                recipient_emails.append(teammate["email"])
            contact = ticket.get("client_contact", "")
            if contact:
                recipient_emails.append(f"{contact.lower().replace(' ', '.')}@example.com")

        subject = f"[Status Update: {new_status.replace('_', ' ').title()}] #{ticket_num}: {ticket.get('subject')}"
        intro = f"The status for complaint #{ticket_num} was updated from '{old_status}' to '{new_status}'."

        text_content = (
            f"{intro}\n\n"
            f"Ticket: #{ticket_num}\n"
            f"New Status: {new_status}\n"
            f"Direct Link: {direct_link}\n"
        )
        html_content = self._render_html(
            headline=f"Status: {new_status.replace('_', ' ').title()}",
            badge_label=new_status,
            badge_color="#10b981" if new_status in ["resolved", "closed"] else "#f59e0b",
            ticket=ticket,
            body_intro=intro,
            details=[
                ("Ticket Number", f"#{ticket_num}"),
                ("Previous Status", old_status),
                ("Current Status", new_status),
                ("Assignee", ticket.get("assignee_name", "Unassigned")),
            ],
            cta_text="View Status in Opsdesk",
            cta_link=direct_link
        )

        watchers = ticket.get("notification_recipients", [])
        all_recipients = list(set(recipient_emails + watchers))

        for recipient in all_recipients:
            res = self.send_email(
                to_email=recipient,
                subject=subject,
                text_content=text_content,
                html_content=html_content,
                event_type="status_changed",
                ticket_id=ticket_num
            )
            results.append(res)
        return results

    def notify_priority_escalated(
        self,
        ticket: Dict[str, Any],
        old_priority: str,
        new_priority: str,
        recipient_emails: Optional[List[str]] = None
    ) -> List[Dict[str, Any]]:
        """Sends priority change or escalation alert."""
        results = []
        ticket_num = ticket.get("ticket_number", "TCK-UNKNOWN")
        direct_link = self.generate_direct_link(ticket_num)

        if not recipient_emails:
            teammate = get_teammate_by_name(ticket.get("assignee_name"))
            recipient_emails = [teammate["email"]] if (teammate and teammate.get("email")) else ["ops-lead@opsdesk.internal"]

        is_escalation = new_priority in ["urgent", "high"] and old_priority in ["normal", "low"]
        subject = f"[{'ESCALATION' if is_escalation else 'Priority Change'}] #{ticket_num} set to {new_priority.upper()}"
        intro = f"Priority on ticket #{ticket_num} was modified from '{old_priority}' to '{new_priority}'."

        text_content = (
            f"{intro}\n\n"
            f"Ticket: #{ticket_num}\n"
            f"Subject: {ticket.get('subject')}\n"
            f"Priority: {new_priority.upper()}\n"
            f"Direct Link: {direct_link}\n"
        )
        html_content = self._render_html(
            headline="Priority Matrix Escalated" if is_escalation else "Priority Updated",
            badge_label=new_priority.upper(),
            badge_color="#dc2626" if new_priority == "urgent" else "#ea580c",
            ticket=ticket,
            body_intro=intro,
            details=[
                ("Ticket Number", f"#{ticket_num}"),
                ("Old Priority", old_priority.upper()),
                ("New Priority", new_priority.upper()),
                ("Assignee", ticket.get("assignee_name", "Unassigned")),
            ],
            cta_text="Respond Immediately",
            cta_link=direct_link
        )

        for recipient in recipient_emails:
            res = self.send_email(
                to_email=recipient,
                subject=subject,
                text_content=text_content,
                html_content=html_content,
                event_type="priority_escalated",
                ticket_id=ticket_num
            )
            results.append(res)
        return results

    def notify_comment_added(
        self,
        ticket: Dict[str, Any],
        comment: Dict[str, Any],
        recipient_emails: Optional[List[str]] = None
    ) -> List[Dict[str, Any]]:
        """Sends alert when a new comment or response is posted on a complaint."""
        results = []
        ticket_num = ticket.get("ticket_number", "TCK-UNKNOWN")
        direct_link = self.generate_direct_link(ticket_num)
        author = comment.get("author_name", "Specialist")
        is_internal = comment.get("is_internal", False)

        if not recipient_emails:
            recipient_emails = []
            teammate = get_teammate_by_name(ticket.get("assignee_name"))
            if teammate and teammate.get("email"):
                recipient_emails.append(teammate["email"])
            # If not internal, notify client
            if not is_internal:
                contact = ticket.get("client_contact", "")
                if contact:
                    recipient_emails.append(f"{contact.lower().replace(' ', '.')}@example.com")
            # Always include shared notification watchers (CC)
            for cc in ticket.get("notification_recipients", []):
                recipient_emails.append(cc)

        subject = f"[New {'Note' if is_internal else 'Reply'}] #{ticket_num}: {ticket.get('subject')}"
        intro = f"{author} added a {'note' if is_internal else 'message'} to ticket #{ticket_num}."

        snippet = comment.get("content", "")
        text_content = (
            f"{intro}\n\n"
            f"Message excerpt:\n\"{snippet}\"\n\n"
            f"Direct Link: {direct_link}\n"
        )
        html_content = self._render_html(
            headline="New Conversation Response",
            badge_label="Internal Note" if is_internal else "Client Reply",
            badge_color="#475569" if is_internal else "#2563eb",
            ticket=ticket,
            body_intro=f"<strong>{author}</strong> posted:<br><blockquote style='margin: 12px 0; padding: 8px 12px; background: #f8fafc; border-left: 3px solid #cbd5e1; font-style: italic;'>{snippet}</blockquote>",
            details=[
                ("Ticket Number", f"#{ticket_num}"),
                ("Author", author),
                ("Type", "Internal Staff Note" if is_internal else "Public Reply"),
            ],
            cta_text="View in Discussion Thread",
            cta_link=direct_link
        )

        for recipient in set(recipient_emails):
            res = self.send_email(
                to_email=recipient,
                subject=subject,
                text_content=text_content,
                html_content=html_content,
                event_type="comment_added",
                ticket_id=ticket_num
            )
            results.append(res)
        return results

    def notify_complaint_resolved(
        self,
        ticket: Dict[str, Any],
        resolution_summary: str,
        recipient_emails: Optional[List[str]] = None
    ) -> List[Dict[str, Any]]:
        """Sends resolution & closure confirmation with verified resolution summary."""
        results = []
        ticket_num = ticket.get("ticket_number", "TCK-UNKNOWN")
        direct_link = self.generate_direct_link(ticket_num)

        if not recipient_emails:
            recipient_emails = []
            contact = ticket.get("client_contact", "")
            if contact:
                recipient_emails.append(f"{contact.lower().replace(' ', '.')}@example.com")
            teammate = get_teammate_by_name(ticket.get("assignee_name"))
            if teammate and teammate.get("email"):
                recipient_emails.append(teammate["email"])

        subject = f"[Resolved] #{ticket_num}: {ticket.get('subject')}"
        intro = f"Complaint #{ticket_num} has been resolved. Please review the resolution summary below."

        text_content = (
            f"{intro}\n\n"
            f"Resolution Summary:\n{resolution_summary}\n\n"
            f"Ticket: #{ticket_num}\n"
            f"Direct Link: {direct_link}\n"
        )
        html_content = self._render_html(
            headline="Complaint Successfully Resolved",
            badge_label="Resolved",
            badge_color="#16a34a",
            ticket=ticket,
            body_intro=f"{intro}<br><br><div style='padding: 12px 16px; background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; color: #166534;'><strong>Resolution Summary:</strong><br>{resolution_summary}</div>",
            details=[
                ("Ticket Number", f"#{ticket_num}"),
                ("Resolved By", ticket.get("assignee_name", "Specialist")),
                ("Status", "Resolved"),
            ],
            cta_text="Review Resolution Proof",
            cta_link=direct_link
        )

        for recipient in set(recipient_emails):
            res = self.send_email(
                to_email=recipient,
                subject=subject,
                text_content=text_content,
                html_content=html_content,
                event_type="complaint_resolved",
                ticket_id=ticket_num
            )
            results.append(res)
        return results

    def send_test_email(
        self,
        to_email: str,
        subject: Optional[str] = None,
        body: Optional[str] = None
    ) -> Dict[str, Any]:
        """Dispatches an interactive test verification email."""
        sub = subject or "[Opsdesk Test] Email Notification Delivery Verification"
        text = body or (
            "This is a test notification dispatched from the Opsdesk Complaint Management platform.\n\n"
            "If you are seeing this message, your outbound email delivery configuration is operational.\n"
            f"Dispatched at: {time.strftime('%Y-%m-%d %H:%M:%S UTC', time.gmtime())}"
        )
        html = f"""
        <div style="font-family: sans-serif; padding: 20px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
          <h2 style="color: #2563eb; margin-top: 0;">&#10003; Opsdesk Outbound Delivery Test</h2>
          <p>{text.replace(chr(10), '<br>')}</p>
          <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 16px 0;">
          <small style="color: #64748b;">Dispatched via {settings.EMAIL_PROVIDER.upper()} | Opsdesk v{settings.VERSION}</small>
        </div>
        """
        return self.send_email(
            to_email=to_email,
            subject=sub,
            text_content=text,
            html_content=html,
            event_type="test_verification",
            skip_dedup=True
        )

email_service = EmailService()
