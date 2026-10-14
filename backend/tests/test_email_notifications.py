import pytest
from fastapi.testclient import TestClient
import time

from app.main import app
from app.core.config import settings
from app.seed import DATA_STORE
from app.modules.email_notifications.service import email_service, EmailService

client = TestClient(app)

@pytest.fixture(autouse=True)
def clean_outbox():
    """Ensure a clean outbox before each test run."""
    email_service.outbox.clear()
    email_service._dedup_cache.clear()
    yield
    email_service.outbox.clear()
    email_service._dedup_cache.clear()

def test_1_email_service_initialization_and_mock_fallback():
    """Verify email service initializes safely with environment defaults and mock fallback."""
    details = email_service.get_provider_details()
    assert "provider" in details
    assert "mode" in details
    assert details["mode"] in ["mock_simulation", "live_smtp"]
    assert details["enabled"] is True
    assert "@" in details["from_address"]
    assert details["frontend_base_url"] == settings.FRONTEND_BASE_URL

    # Test disabled behavior
    custom_service = EmailService()
    settings.EMAIL_NOTIFICATIONS_ENABLED = False
    res = custom_service.send_email(
        to_email="test@example.com",
        subject="Disabled Test",
        text_content="Should not send"
    )
    settings.EMAIL_NOTIFICATIONS_ENABLED = True
    assert res["status"] == "disabled"
    assert res["delivered"] is False

def test_2_new_complaint_registration_notifications():
    """Verify new complaint triggers both complainant acknowledgment and assignee dispatch."""
    payload = {
        "subject": "Critical checkout gateway 504 timeout",
        "client": "Acme Corp",
        "client_contact": "John Doe",
        "priority": "urgent",
        "category": "Checkout",
        "description": "Payment authorization drops every 10 minutes."
    }
    resp = client.post("/api/v1/tickets", json=payload)
    assert resp.status_code == 200
    ticket = resp.json()
    ticket_num = ticket["ticket_number"]

    # Verify outbox received 2 emails: complainant receipt and assignee dispatch
    assert len(email_service.outbox) >= 2
    recipients = [m["to"] for m in email_service.outbox]
    
    # Complainant acknowledgment check
    assert any("john.doe@example.com" in r for r in recipients)
    # Assignee dispatch check (Dharshan or active team member)
    assert any("opsdesk.internal" in r for r in recipients)

    # Check that ticket number and direct link appear in email
    complainant_email = next(m for m in email_service.outbox if "john.doe@example.com" in m["to"])
    assert ticket_num in complainant_email["subject"]
    assert f"?ticket={ticket_num}" in complainant_email["text"]

def test_3_assignment_notification_to_teammate():
    """Verify assigning a complaint triggers an alert to the assigned teammate with direct link."""
    # Find or use first ticket
    ticket_id = DATA_STORE["tickets"][0]["id"]
    ticket_num = DATA_STORE["tickets"][0]["ticket_number"]

    # Assign to Rohit (tm-2)
    assign_payload = {
        "member_id": "tm-2",
        "member_name": "Rohit",
        "member_role": "Technical Specialist"
    }
    resp = client.patch(f"/api/v1/tickets/{ticket_id}/assign", json=assign_payload)
    assert resp.status_code == 200

    # Verify notification delivered to Rohit
    rohit_emails = [m for m in email_service.outbox if m["to"] == "rohit@opsdesk.internal"]
    assert len(rohit_emails) >= 1
    latest_email = rohit_emails[0]
    assert ticket_num in latest_email["subject"]
    assert f"?ticket={ticket_num}" in latest_email["text"]
    assert "assigned" in latest_email["subject"].lower()

def test_4_status_update_notifications():
    """Verify status changes trigger notification alerts to relevant stakeholders."""
    ticket = DATA_STORE["tickets"][0]
    ticket_id = ticket["id"]
    ticket_num = ticket["ticket_number"]

    status_payload = {
        "status": "in_progress"
    }
    resp = client.patch(f"/api/v1/tickets/{ticket_id}/status", json=status_payload)
    assert resp.status_code == 200

    status_emails = [m for m in email_service.outbox if m.get("event_type") == "status_changed"]
    assert len(status_emails) >= 1
    assert "Status Update: In Progress" in status_emails[0]["subject"]

def test_5_reassignment_handover_notifications():
    """Verify reassigning a complaint alerts the new assignee and sends a handover alert to previous assignee."""
    ticket = DATA_STORE["tickets"][0]
    ticket_id = ticket["id"]
    ticket_num = ticket["ticket_number"]

    # Current assignee is Rohit. Reassign to Keerthana (tm-5)
    reassign_payload = {
        "member_id": "tm-5",
        "member_name": "Keerthana",
        "member_role": "Escalations Specialist"
    }
    resp = client.patch(f"/api/v1/tickets/{ticket_id}/assign", json=reassign_payload)
    assert resp.status_code == 200

    # New assignee alert (Keerthana)
    keerthana_emails = [m for m in email_service.outbox if m["to"] == "keerthana@opsdesk.internal"]
    assert len(keerthana_emails) >= 1
    assert "reassigned" in keerthana_emails[0]["subject"].lower()

    # Previous assignee handover alert (Rohit)
    handover_emails = [m for m in email_service.outbox if m.get("event_type") == "complaint_handover_previous"]
    assert len(handover_emails) >= 1
    assert handover_emails[0]["to"] == "rohit@opsdesk.internal"
    assert "Handover Complete" in handover_emails[0]["subject"]

def test_6_priority_escalation_notifications():
    """Verify priority changes and escalations dispatch an immediate notification."""
    ticket = DATA_STORE["tickets"][0]
    ticket_id = ticket["id"]
    ticket["priority"] = "normal"  # Set to normal first so escalation is definite

    review_payload = {
        "priority": "urgent",
        "category": "Security Vulnerability",
        "reviewer_notes": "Immediate attention required due to potential breach"
    }
    resp = client.patch(f"/api/v1/tickets/{ticket_id}/review", json=review_payload)
    assert resp.status_code == 200

    escalation_emails = [m for m in email_service.outbox if m.get("event_type") == "priority_escalated"]
    assert len(escalation_emails) >= 1
    assert "ESCALATION" in escalation_emails[0]["subject"]
    assert "URGENT" in escalation_emails[0]["text"]

def test_7_comment_response_notifications():
    """Verify adding notes or responses triggers email notifications to the thread."""
    ticket = DATA_STORE["tickets"][0]
    ticket_id = ticket["id"]

    comment_payload = {
        "author_name": "Keerthana",
        "is_internal": False,
        "content": "We have identified the root cause in the Redis connection pool. Applying patch."
    }
    resp = client.post(f"/api/v1/tickets/{ticket_id}/comments", json=comment_payload)
    assert resp.status_code == 200

    comment_emails = [m for m in email_service.outbox if m.get("event_type") == "comment_added"]
    assert len(comment_emails) >= 1
    assert "Redis connection pool" in comment_emails[0]["text"]

def test_8_inbound_email_deduplication():
    """Verify inbound email idempotency suppresses duplicate messages with same Message-ID."""
    webhook_payload = {
        "message_id": f"<test-unique-msg-{int(time.time())}@client.com>",
        "from_email": "client@client.com",
        "from_name": "Test Client",
        "to_email": "support@opsdesk.internal",
        "subject": "App crashes on login page",
        "body_text": "Clicking login leads to white screen error."
    }

    # First send -> creates ticket
    resp1 = client.post("/api/v1/webhooks/email/inbound", json=webhook_payload)
    assert resp1.status_code == 200
    assert resp1.json()["action"] == "ticket_created"

    # Second send with identical message_id -> idempotent duplicate 200 OK
    resp2 = client.post("/api/v1/webhooks/email/inbound", json=webhook_payload)
    assert resp2.status_code == 200
    assert resp2.json().get("duplicate") is True

def test_9_attachment_validation_and_resolution_notification():
    """Verify resolving a ticket requires resolution summary and sends resolution confirmation."""
    ticket = DATA_STORE["tickets"][0]
    ticket_id = ticket["id"]

    # Without resolution summary -> must fail 422
    resp_fail = client.patch(f"/api/v1/tickets/{ticket_id}/status", json={"status": "resolved"})
    assert resp_fail.status_code == 422

    # With resolution summary -> succeeds and sends resolution email
    resp_ok = client.patch(f"/api/v1/tickets/{ticket_id}/status", json={
        "status": "resolved",
        "resolution_summary": "Upgraded Redis connection pool to 200 connections and added circuit breaker."
    })
    assert resp_ok.status_code == 200

    res_emails = [m for m in email_service.outbox if m.get("event_type") == "complaint_resolved"]
    assert len(res_emails) >= 1
    assert "Resolved" in res_emails[0]["subject"]
    assert "Upgraded Redis connection pool" in res_emails[0]["text"]

def test_10_direct_complaint_link_generation():
    """Verify direct complaint deep links are accurately formatted and navigable."""
    sample_ticket = "TCK-99881"
    link = email_service.generate_direct_link(sample_ticket)
    assert link == f"{settings.FRONTEND_BASE_URL}?ticket={sample_ticket}"

    # Verify notification API endpoints
    config_resp = client.get("/api/v1/notifications/config")
    assert config_resp.status_code == 200
    config_data = config_resp.json()
    assert config_data["status"] == "success"
    assert len(config_data["team_recipients"]) >= 5  # Baseline specialists intact

    # Test outbox endpoint
    outbox_resp = client.get("/api/v1/notifications/outbox")
    assert outbox_resp.status_code == 200
    assert "data" in outbox_resp.json()

    # Test test-email endpoint
    test_email_resp = client.post("/api/v1/notifications/test-email", json={
        "to_email": "dharshan@opsdesk.internal",
        "subject": "Test Verification Ping"
    })
    assert test_email_resp.status_code == 200
    assert test_email_resp.json()["status"] == "success"
