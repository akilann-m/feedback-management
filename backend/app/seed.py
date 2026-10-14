from typing import Dict, List, Any, Optional
import datetime

# Initial realistic state aligned with Opsdesk v2.4 visual reference
DATA_STORE: Dict[str, Any] = {
    "tickets": [
        {
            "id": "tck-142",
            "ticket_number": "TCK-00142",
            "ticket_token": "tk-a7b9c1d2e3f4",
            "subject": "Payment checkout error during checkout webhook",
            "client": "Apex Global",
            "client_contact": "Sarah Jenkins",
            "priority": "urgent",
            "status": "in_progress",
            "assignee_name": "Dharshan",
            "assignee_initials": "DH",
            "assignee_role": "Support Lead",
            "sla_minutes_remaining": 18,
            "sla_due_label": "18m left",
            "category": "Checkout",
            "description": "When clients checkout via Visa or Mastercard 3D Secure, the response webhook from our EU gateway times out at exactly 30,000ms. Affected 14 checkout sessions between 09:00 and 11:30 UTC today.",
            "comments": [
                {
                    "id": "c-1",
                    "author_name": "Sarah Jenkins",
                    "author_role": "client",
                    "is_internal": False,
                    "content": "We noticed multiple payment drop-offs on EU storefronts. The webhook payload contains status 504.",
                    "created_at": "Today, 09:12 AM"
                },
                {
                    "id": "c-2",
                    "author_name": "Dharshan",
                    "author_role": "agent",
                    "is_internal": True,
                    "content": "Investigated gateway logs: found 504 Gateway Timeout from EU load balancer IP 194.28.12.4. Upstream gateway acknowledged packet queue backup. Preparing patch routing.",
                    "created_at": "Today, 09:35 AM"
                }
            ],
            "attachments": [
                {
                    "id": "att-1",
                    "name": "checkout_session_error_capture.png",
                    "size": "1.8 MB",
                    "type": "image",
                    "scan_verdict": "clean"
                },
                {
                    "id": "att-2",
                    "name": "screen_recording_repro_full.mp4",
                    "size": "14.2 MB",
                    "type": "video",
                    "scan_verdict": "clean"
                }
            ],
            "updated_at": "Just now"
        },
        {
            "id": "tck-139",
            "ticket_number": "TCK-00139",
            "ticket_token": "tk-b8c9d0e1f2a3",
            "subject": "Login issue with single sign-on redirect loop",
            "client": "Vanguard Financial",
            "client_contact": "Dominic H.",
            "priority": "high",
            "status": "assigned",
            "assignee_name": "Rohit",
            "assignee_initials": "RO",
            "assignee_role": "Technical Specialist",
            "sla_minutes_remaining": 72,
            "sla_due_label": "1h 12m left",
            "category": "Access",
            "description": "Staff members using Okta SAML 2.0 receive an infinite redirect loop when accessing the analytics dashboard.",
            "comments": [],
            "attachments": [],
            "updated_at": "24m ago"
        },
        {
            "id": "tck-138",
            "ticket_number": "TCK-00138",
            "ticket_token": "tk-c9d0e1f2a3b4",
            "subject": "Security certificate expiration warning on API domain",
            "client": "Meridian Health",
            "client_contact": "Dr. Aris",
            "priority": "high",
            "status": "in_progress",
            "assignee_name": "Dharshan",
            "assignee_initials": "DH",
            "assignee_role": "Support Lead",
            "sla_minutes_remaining": 165,
            "sla_due_label": "2h 45m left",
            "category": "Security",
            "description": "Wildcard TLS certificate for api.meridianhealth.com expires in 48 hours.",
            "comments": [],
            "attachments": [],
            "updated_at": "1h ago"
        }
    ],
    "emails": [
        {
            "id": "em-1",
            "message_id": "<20261012.091218.apex.support@apexglobal.com>",
            "from_name": "Sarah Jenkins",
            "from_email": "sarah.jenkins@apexglobal.com",
            "to_email": "support+tk-a7b9c1d2e3f4@opsdesk.internal",
            "subject": "Payment checkout error during checkout webhook",
            "snippet": "When clients checkout via Visa or Mastercard 3D Secure, the response webhook times out...",
            "body": "When clients checkout via Visa or Mastercard 3D Secure, the response webhook from our EU gateway times out at exactly 30,000ms.\n\nAPI Authorization Key: [API_KEY REDACTED]\nBearer Token: [BEARER_TOKEN REDACTED]",
            "received_at": "Today, 09:12 AM",
            "is_unread": True,
            "has_attachments": True,
            "is_dkim_verified": True,
            "related_ticket_number": "TCK-00142"
        }
    ],
    "team": [
        {
            "id": "tm-1",
            "name": "Dharshan",
            "email": "dharshan@opsdesk.internal",
            "initials": "DH",
            "role": "Support Lead",
            "shift": "Morning Shift (8 AM – 4 PM)",
            "availability": "available",
            "active_tickets": 4,
            "avg_resolution_minutes": 18,
            "backup_assignee_id": "tm-2",
            "backup_assignee_name": "Rohit"
        },
        {
            "id": "tm-2",
            "name": "Rohit",
            "email": "rohit@opsdesk.internal",
            "initials": "RO",
            "role": "Technical Specialist",
            "shift": "Morning Shift (8 AM – 4 PM)",
            "availability": "on_break",
            "active_tickets": 6,
            "avg_resolution_minutes": 24,
            "break_minutes_remaining": 15,
            "backup_assignee_id": "tm-1",
            "backup_assignee_name": "Dharshan"
        },
        {
            "id": "tm-3",
            "name": "Yokesh",
            "email": "yokesh@opsdesk.internal",
            "initials": "YO",
            "role": "Cloud & Security Specialist",
            "shift": "Afternoon Shift (12 PM – 8 PM)",
            "availability": "available",
            "active_tickets": 3,
            "avg_resolution_minutes": 32,
            "backup_assignee_id": "tm-4",
            "backup_assignee_name": "Saravanan"
        },
        {
            "id": "tm-4",
            "name": "Saravanan",
            "email": "saravanan@opsdesk.internal",
            "initials": "SA",
            "role": "Operations Lead",
            "shift": "Afternoon Shift (12 PM – 8 PM)",
            "availability": "available",
            "active_tickets": 5,
            "avg_resolution_minutes": 28,
            "backup_assignee_id": "tm-3",
            "backup_assignee_name": "Yokesh"
        },
        {
            "id": "tm-5",
            "name": "Keerthana",
            "email": "keerthana@opsdesk.internal",
            "initials": "KE",
            "role": "Escalations Specialist",
            "shift": "Night Shift (8 PM – 4 AM)",
            "availability": "offline",
            "active_tickets": 1,
            "avg_resolution_minutes": 19,
            "backup_assignee_id": "tm-1",
            "backup_assignee_name": "Dharshan"
        }
    ],
    "audit_logs": [
        {
            "id": "aud-1",
            "time": "Today, 9:15 AM",
            "person_name": "Dharshan",
            "person_role": "Support Lead",
            "action_taken": "Updated ticket status to In Progress on #TCK-00142",
            "item_affected": "#TCK-00142 (Payment error)",
            "status": "completed"
        },
        {
            "id": "aud-2",
            "time: ": "Today, 8:42 AM",
            "person_name": "Saravanan",
            "person_role": "Operations Lead",
            "action_taken": "Handed over 3 active tickets to Rohit",
            "item_affected": "Shift Handover",
            "status": "verified"
        }
    ],
    "ingested_hashes": set(),
    "email_config": {
        "incoming": {
            "provider": "gmail_oauth",
            "mailbox_address": "support@opsdesk.internal",
            "status": "connected",
            "is_active": True,
            "polling_interval_seconds": 60,
            "last_sync_time": "Today, 09:12 AM",
            "last_sync_status": "success",
            "unprocessed_count": 0,
            "error_message": None,
            "auth_type": "oauth2"
        },
        "outgoing": {
            "provider": "smtp",
            "from_name": "Opsdesk Support",
            "from_address": "notifications@opsdesk.internal",
            "status": "active",
            "host": "smtp.gmail.com",
            "port": 587,
            "use_tls": True,
            "last_test_time": "Today, 09:15 AM",
            "last_test_status": "success"
        }
    }
}

def get_teammate_by_name(name: str) -> Optional[Dict[str, Any]]:
    if not name:
        return None
    name_clean = name.strip().lower()
    return next((tm for tm in DATA_STORE["team"] if tm["name"].lower() == name_clean), None)

def get_teammate_by_id(member_id: str) -> Optional[Dict[str, Any]]:
    if not member_id:
        return None
    return next((tm for tm in DATA_STORE["team"] if tm["id"] == member_id), None)

def get_backup_teammate(member_or_id: Any) -> Optional[Dict[str, Any]]:
    """Resolves the configured backup teammate for absence coverage."""
    if isinstance(member_or_id, dict):
        member = member_or_id
    else:
        member = get_teammate_by_id(member_or_id)

    if not member or not member.get("backup_assignee_id"):
        # Fallback to Dharshan (Support Lead)
        return get_teammate_by_id("tm-1")
    return get_teammate_by_id(member["backup_assignee_id"])

# Initialize SQLite database persistence and load persistent records
try:
    from app.db import init_database, load_team_from_db, load_tickets_from_db, db_recalculate_active_ticket_counts
    init_database(DATA_STORE)
    db_recalculate_active_ticket_counts()
    db_team = load_team_from_db()
    if db_team:
        DATA_STORE["team"] = db_team
    db_tickets = load_tickets_from_db()
    if db_tickets:
        DATA_STORE["tickets"] = db_tickets
except Exception as e:
    pass


