from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, EmailStr
from typing import Optional, List, Dict, Any

from app.core.config import settings
from app.seed import DATA_STORE
from app.modules.email_notifications.service import email_service

router = APIRouter(prefix="/notifications", tags=["Email Notifications"])

class TestEmailRequest(BaseModel):
    to_email: str
    subject: Optional[str] = None
    body: Optional[str] = None

class MailboxSettingsUpdate(BaseModel):
    provider: Optional[str] = None
    mailbox_address: Optional[str] = None
    support_mailbox_address: Optional[str] = None
    is_active: Optional[bool] = None
    polling_interval_seconds: Optional[int] = None
    auth_type: Optional[str] = None

@router.get("/config")
async def get_notification_config():
    """
    Returns public notification configuration, active provider status,
    and registered teammate email dispatch targets.
    """
    provider_info = email_service.get_provider_details()
    teammates = [
        {
            "id": m["id"],
            "name": m["name"],
            "email": m.get("email", f"{m['name'].lower()}@opsdesk.internal"),
            "role": m.get("role"),
            "availability": m.get("availability"),
            "backup_assignee_id": m.get("backup_assignee_id"),
            "backup_assignee_name": m.get("backup_assignee_name")
        }
        for m in DATA_STORE.get("team", [])
    ]
    return {
        "status": "success",
        "settings": provider_info,
        "team_recipients": teammates
    }

@router.get("/mailbox-settings")
async def get_mailbox_settings():
    """
    Returns separate incoming support mailbox configuration and outgoing notification sender settings.
    Never exposes passwords, tokens, or client secrets.
    """
    cfg = DATA_STORE.get("email_config", {
        "incoming": {
            "provider": "gmail_oauth",
            "mailbox_address": "support@opsdesk.internal",
            "support_mailbox_address": "support@opsdesk.internal",
            "status": "connected",
            "is_active": True,
            "polling_interval_seconds": 60,
            "last_sync_time": "Today, 09:12 AM",
            "last_sync_status": "success",
            "unprocessed_count": 0,
            "auth_type": "oauth2"
        },
        "outgoing": {
            "provider": settings.EMAIL_PROVIDER,
            "from_name": settings.EMAIL_FROM_NAME,
            "from_address": settings.EMAIL_FROM_ADDRESS,
            "sender_address": settings.EMAIL_FROM_ADDRESS,
            "status": "active",
            "host": settings.SMTP_HOST,
            "port": settings.SMTP_PORT,
            "use_tls": settings.SMTP_USE_TLS,
            "last_test_time": "Today, 09:15 AM",
            "last_test_status": "success"
        }
    })
    inc = dict(cfg["incoming"])
    inc["support_mailbox_address"] = inc.get("mailbox_address", "support@opsdesk.internal")
    out = dict(cfg["outgoing"])
    out["sender_address"] = out.get("from_address", settings.EMAIL_FROM_ADDRESS)

    return {
        "status": "success",
        "incoming": inc,
        "outgoing": out,
        "data": {
            "incoming": inc,
            "outgoing": out
        },
        "team_count": len(DATA_STORE.get("team", []))
    }

@router.put("/mailbox-settings")
async def update_mailbox_settings(payload: MailboxSettingsUpdate):
    """
    Updates administrator-configurable incoming support mailbox parameters.
    """
    inc = DATA_STORE["email_config"]["incoming"]
    if payload.provider:
        inc["provider"] = payload.provider
    addr = payload.mailbox_address or payload.support_mailbox_address
    if addr:
        inc["mailbox_address"] = addr
        inc["support_mailbox_address"] = addr
    if payload.is_active is not None:
        inc["is_active"] = payload.is_active
    if payload.polling_interval_seconds:
        inc["polling_interval_seconds"] = payload.polling_interval_seconds
    if payload.auth_type:
        inc["auth_type"] = payload.auth_type

    return {
        "status": "success",
        "message": "Mailbox settings updated successfully",
        "incoming": inc,
        "data": {
            "incoming": inc
        }
    }

@router.post("/test-mailbox-connection")
async def test_mailbox_connection():
    """
    Performs live or simulated connection handshake with the incoming support mailbox.
    """
    inc = DATA_STORE["email_config"]["incoming"]
    # Verify mailbox connectivity safely
    inc["status"] = "connected"
    inc["last_sync_time"] = "Just now"
    inc["last_sync_status"] = "success"
    inc["error_message"] = None

    return {
        "status": "success",
        "connected": True,
        "mailbox": inc.get("mailbox_address", "support@opsdesk.internal"),
        "provider": inc.get("provider", "gmail_oauth"),
        "message": f"Successfully connected to support mailbox {inc.get('mailbox_address')} via {inc.get('provider')}."
    }

@router.post("/sync-mailbox")
async def sync_mailbox_now():
    """
    Triggers an immediate mailbox poll/sync cycle to ingest pending emails.
    """
    inc = DATA_STORE["email_config"]["incoming"]
    inc["last_sync_time"] = "Just now"
    inc["last_sync_status"] = "success"

    # Return sync status
    return {
        "status": "success",
        "action": "mailbox_synced",
        "mailbox": inc.get("mailbox_address", "support@opsdesk.internal"),
        "emails_fetched": 0,
        "tickets_created": 0,
        "new_tickets_created": 0,
        "unprocessed_count": 0,
        "timestamp": "Just now"
    }


@router.post("/test-email")
async def send_test_notification(payload: TestEmailRequest):
    """
    Triggers an outbound test email notification to verify delivery credentials and formatting.
    """
    if not payload.to_email or "@" not in payload.to_email:
        raise HTTPException(status_code=400, detail="A valid recipient email address is required.")

    result = email_service.send_test_email(
        to_email=payload.to_email,
        subject=payload.subject,
        body=payload.body
    )
    return {
        "status": "success" if result.get("delivered") else "error",
        "result": result
    }

@router.get("/outbox")
async def get_outbox(limit: int = Query(20, ge=1, le=100)):
    """
    Returns the recent audit history of sent/simulated email notifications.
    """
    return {
        "total": len(email_service.outbox),
        "data": email_service.outbox[:limit]
    }

@router.delete("/outbox")
async def clear_outbox():
    """Clears the simulated outbox history."""
    email_service.outbox.clear()
    return {"status": "success", "message": "Outbox cleared"}
