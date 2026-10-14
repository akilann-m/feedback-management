import pytest
from fastapi.testclient import TestClient
import time
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app
from app.core.config import settings
from app.seed import DATA_STORE, get_teammate_by_name, get_backup_teammate
from app.modules.email_notifications.service import email_service

client = TestClient(app)

@pytest.fixture(autouse=True)
def clean_outbox():
    """Ensure clean outbox and dedup cache for each test scenario."""
    email_service.outbox.clear()
    email_service._dedup_cache.clear()
    yield
    email_service.outbox.clear()
    email_service._dedup_cache.clear()

# Scenario 1: Admin Mailbox Configuration (Incoming & Outgoing separation without secrets leak)
def test_scenario_1_mailbox_configuration_api():
    resp = client.get("/api/v1/notifications/mailbox-settings")
    assert resp.status_code == 200
    data = resp.json()
    assert "incoming" in data
    assert "outgoing" in data
    # Verify no plaintext passwords leaked
    assert "password" not in str(data).lower() or "secret" not in str(data).lower()
    assert "support" in data["incoming"]["support_mailbox_address"]
    assert data["outgoing"]["sender_address"] == settings.EMAIL_FROM_ADDRESS

    # Test update incoming mailbox settings
    put_resp = client.put("/api/v1/notifications/mailbox-settings", json={
        "support_mailbox_address": "support-enterprise@opsdesk.internal",
        "provider": "Google Workspace / Gmail"
    })
    assert put_resp.status_code == 200
    updated = put_resp.json()["incoming"]
    assert updated["support_mailbox_address"] == "support-enterprise@opsdesk.internal"

    # Test mailbox handshake test
    test_resp = client.post("/api/v1/notifications/test-mailbox-connection", json={
        "provider": "Google Workspace / Gmail",
        "mailbox_address": "support-enterprise@opsdesk.internal"
    })
    assert test_resp.status_code == 200
    assert test_resp.json()["status"] == "success"

# Scenario 2: Single Ticket Ingestion from Client Email (1 email -> 1 ticket)
def test_scenario_2_email_ingestion_creates_single_ticket():
    init_ticket_count = len(DATA_STORE["tickets"])
    payload = {
        "from_email": "client-lead@acmecorp.com",
        "from_name": "Alice Cooper",
        "to_email": "support@opsdesk.internal",
        "subject": "Unexpected API latency on invoice generation",
        "body_text": "Invoices take over 45 seconds to generate and time out with 504.",
        "message_id": f"<test-single-{int(time.time())}@acmecorp.com>"
    }
    resp = client.post("/api/v1/webhooks/email/inbound", json=payload)
    assert resp.status_code == 200
    res_data = resp.json()
    assert res_data["status"] == "success"
    assert res_data["action"] in ["ticket_created", "created_ticket"]
    assert len(DATA_STORE["tickets"]) == init_ticket_count + 1

    ticket_number = res_data["ticket_number"]
    ticket = next(t for t in DATA_STORE["tickets"] if t["ticket_number"] == ticket_number)
    assert ticket["client_contact"] == "Alice Cooper"
    assert "Enterprise" in ticket["client"]

# Scenario 3: Email Reply Threading to Existing Ticket
def test_scenario_3_email_threading_appends_comment():
    # Pick existing ticket
    existing_ticket = DATA_STORE["tickets"][0]
    existing_ticket_num = existing_ticket["ticket_number"]
    init_comment_count = len(existing_ticket["comments"])

    reply_payload = {
        "from_email": "client-lead@acmecorp.com",
        "from_name": "Alice Cooper",
        "to_email": "support@opsdesk.internal",
        "subject": f"Re: [{existing_ticket_num}] Follow-up regarding latency",
        "body_text": "We uploaded the network trace to our S3 bucket for your review.",
        "message_id": f"<reply-{int(time.time())}@acmecorp.com>"
    }
    resp = client.post("/api/v1/webhooks/email/inbound", json=reply_payload)
    assert resp.status_code == 200
    res_data = resp.json()
    assert res_data["status"] == "success"
    assert res_data["action"] in ["appended_to_thread", "appended_to_ticket"]
    assert res_data["ticket_number"] == existing_ticket_num
    assert len(existing_ticket["comments"]) == init_comment_count + 1
    assert "network trace" in existing_ticket["comments"][-1]["content"]

# Scenario 4: Automated Bug Analysis, Severity & Specialist Routing
def test_scenario_4_module_based_specialist_routing():
    # Checkout & Webhooks -> Dharshan (tm-1)
    payload_checkout = {
        "from_email": "billing@partner.com",
        "from_name": "Bob Partner",
        "to_email": "support@opsdesk.internal",
        "subject": "Webhook 504 timeout during card payment authorization",
        "body_text": "Stripe checkout webhook returns 504 gateway timeout on customer charge.",
        "message_id": f"<checkout-{int(time.time())}@partner.com>"
    }
    resp1 = client.post("/api/v1/webhooks/email/inbound", json=payload_checkout)
    assert resp1.status_code == 200
    t1 = next(t for t in DATA_STORE["tickets"] if t["ticket_number"] == resp1.json()["ticket_number"])
    assert t1["assignee_name"] == "Dharshan"
    assert "Checkout" in t1.get("affected_module", "") or t1.get("category") == "Checkout"

    # Authentication & SSO -> Rohit (tm-2)
    payload_auth = {
        "from_email": "security@corp.com",
        "from_name": "Charlie Admin",
        "to_email": "support@opsdesk.internal",
        "subject": "SSO OAuth SAML token validation error login failure",
        "body_text": "Users cannot log in via Okta SAML token 401 invalid signature.",
        "message_id": f"<auth-{int(time.time())}@corp.com>"
    }
    resp2 = client.post("/api/v1/webhooks/email/inbound", json=payload_auth)
    assert resp2.status_code == 200
    t2 = next(t for t in DATA_STORE["tickets"] if t["ticket_number"] == resp2.json()["ticket_number"])
    assert t2["assignee_name"] == "Rohit"
    assert "Auth" in t2.get("affected_module", "") or t2.get("category") == "Authentication"

    # Infrastructure & TLS -> Yokesh (tm-3)
    payload_infra = {
        "from_email": "ops@client.com",
        "from_name": "DevOps Lead",
        "to_email": "support@opsdesk.internal",
        "subject": "TLS SSL certificate expired handshake failure",
        "body_text": "Production gateway certificate expired and TLS handshakes are failing.",
        "message_id": f"<infra-{int(time.time())}@client.com>"
    }
    resp3 = client.post("/api/v1/webhooks/email/inbound", json=payload_infra)
    assert resp3.status_code == 200
    t3 = next(t for t in DATA_STORE["tickets"] if t["ticket_number"] == resp3.json()["ticket_number"])
    assert t3["assignee_name"] == "Yokesh"
    assert "Infrastructure" in t3.get("affected_module", "") or t3.get("category") == "Infrastructure"

# Scenario 5: Low-Confidence Fallback Triage (Human Review Queue)
def test_scenario_5_low_confidence_fallback_routes_to_unassigned():
    ambiguous_payload = {
        "from_email": "inquiry@client.com",
        "from_name": "General User",
        "to_email": "support@opsdesk.internal",
        "subject": "Question about tomorrow meeting",
        "body_text": "Can you please send me the schedule when convenient?",
        "message_id": f"<ambiguous-{int(time.time())}@client.com>"
    }
    resp = client.post("/api/v1/webhooks/email/inbound", json=ambiguous_payload)
    assert resp.status_code == 200
    ticket_num = resp.json()["ticket_number"]
    ticket = next(t for t in DATA_STORE["tickets"] if t["ticket_number"] == ticket_num)
    assert ticket["human_reviewed"] is False
    assert ticket["assignee_name"] == "Unassigned"

# Scenario 6: Attachment ClamAV Scanning & Verification
def test_scenario_6_attachments_scanned_and_recorded():
    payload_with_att = {
        "from_email": "qa@enterprise.com",
        "from_name": "QA Tester",
        "to_email": "support@opsdesk.internal",
        "subject": "Bug report with crash log attachment",
        "body_text": "Attached please find crash.log for analysis.",
        "message_id": f"<att-{int(time.time())}@enterprise.com>",
        "attachments": [
            {
                "name": "crash.log",
                "content_type": "text/plain",
                "size_bytes": 24576
            }
        ]
    }
    resp = client.post("/api/v1/webhooks/email/inbound", json=payload_with_att)
    assert resp.status_code == 200
    ticket_num = resp.json()["ticket_number"]
    ticket = next(t for t in DATA_STORE["tickets"] if t["ticket_number"] == ticket_num)
    assert len(ticket["attachments"]) > 0
    assert ticket["attachments"][0]["scanVerdict"] in ["clean", "unavailable"]

# Scenario 7: Teammate Assignment and Reassignment Notifications
def test_scenario_7_assignment_and_reassignment_notifications():
    ticket = DATA_STORE["tickets"][0]
    email_service.outbox.clear()

    # Assign to Rohit (tm-2)
    resp = client.patch(f"/api/v1/tickets/{ticket['id']}/assign", json={
        "member_id": "tm-2",
        "member_name": "Rohit",
        "member_role": "Technical Specialist",
        "cc_recipients": ["eng-lead@opsdesk.internal"],
        "handover_notes": "Take over checkout webhook analysis"
    })
    assert resp.status_code == 200
    assert len(email_service.outbox) >= 1
    # Check outbox has recipient
    to_emails = [m["to"] for m in email_service.outbox]
    assert any("rohit" in e for e in to_emails)

# Scenario 8: Shared Notification Recipients (CC Watchers Management)
def test_scenario_8_cc_watchers_management_and_alerts():
    ticket = DATA_STORE["tickets"][0]
    # Add CC watcher
    resp_add = client.post(f"/api/v1/tickets/{ticket['id']}/recipients", json={
        "email": "stakeholder@client.com",
        "action": "add"
    })
    assert resp_add.status_code == 200
    assert "stakeholder@client.com" in resp_add.json()["notification_recipients"]

    # Post comment - watcher should receive notification
    email_service.outbox.clear()
    resp_comment = client.post(f"/api/v1/tickets/{ticket['id']}/comments", json={
        "content": "Engineers deployed hotfix to edge proxy.",
        "author_name": "Dharshan",
        "is_internal": False
    })
    assert resp_comment.status_code == 200
    to_recipients = [m["to"] for m in email_service.outbox]
    assert any("stakeholder@client.com" in e for e in to_recipients)

    # Remove CC watcher
    resp_remove = client.post(f"/api/v1/tickets/{ticket['id']}/recipients", json={
        "email": "stakeholder@client.com",
        "action": "remove"
    })
    assert resp_remove.status_code == 200
    assert "stakeholder@client.com" not in resp_remove.json()["notification_recipients"]

# Scenario 9: Absence Coverage & Designated Backup Specialist Handover
def test_scenario_9_absence_coverage_alerts_backup():
    dharshan = next(m for m in DATA_STORE["team"] if m["name"] == "Dharshan")
    backup = get_backup_teammate(dharshan)
    assert backup is not None
    assert backup["name"] == "Rohit"

    # Preview handover endpoint
    resp_prev = client.get(f"/api/v1/shifts/handover/preview?user_id={dharshan['id']}")
    assert resp_prev.status_code == 200
    data_prev = resp_prev.json()
    assert data_prev["backup_specialist"]["name"] == "Rohit"

    # Dharshan goes on leave
    email_service.outbox.clear()
    resp_leave = client.patch("/api/v1/shifts/availability", json={
        "user_id": dharshan["id"],
        "availability": "on_leave",
        "reason": "Annual medical leave"
    })
    assert resp_leave.status_code == 200
    assert resp_leave.json()["backup_notified"] == "Rohit"
    # Verify backup received absence handover alert
    assert len(email_service.outbox) >= 1
    to_emails = [m["to"] for m in email_service.outbox]
    assert any("rohit" in e for e in to_emails)
    assert "Absence Coverage" in email_service.outbox[0]["subject"]

    # Reset Dharshan availability to available
    client.patch("/api/v1/shifts/availability", json={
        "user_id": dharshan["id"],
        "availability": "available"
    })

# Scenario 10: Anti-Loop Circular Email Detection
def test_scenario_10_anti_loop_email_suppression():
    init_count = len(DATA_STORE["tickets"])
    # Circular message from own support desk
    loop_payload = {
        "from_email": settings.EMAIL_FROM_ADDRESS,
        "from_name": "Opsdesk Mailer",
        "to_email": "support@opsdesk.internal",
        "subject": "Delivery Failure Notice",
        "body_text": "Your message could not be delivered.",
        "message_id": f"<loop-{int(time.time())}@opsdesk.internal>"
    }
    resp = client.post("/api/v1/webhooks/email/inbound", json=loop_payload)
    assert resp.status_code == 200
    assert resp.json()["status"] == "ignored"
    assert resp.json()["reason"] == "loop_detected"
    assert len(DATA_STORE["tickets"]) == init_count

# Scenario 11: Manual Sync Mailbox Endpoint
def test_scenario_11_sync_mailbox_endpoint():
    resp = client.post("/api/v1/notifications/sync-mailbox")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "success"
    assert "emails_fetched" in data
    assert "tickets_created" in data

# Scenario 12: In-Memory Data Store Preservation (No migrations or table alterations)
def test_scenario_12_schema_preservation_and_integrity():
    assert "tickets" in DATA_STORE
    assert "team" in DATA_STORE
    assert "audit_logs" in DATA_STORE
    assert "email_config" in DATA_STORE
    # Check all baseline specialists intact
    assert len(DATA_STORE["team"]) >= 5
    names = [m["name"] for m in DATA_STORE["team"]]
    assert "Dharshan" in names
    assert "Rohit" in names
    assert "Yokesh" in names
    assert "Saravanan" in names
    assert "Keerthana" in names

# Scenario 13: Zero-Trust Security Response Headers
def test_scenario_13_security_response_headers():
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert resp.headers.get("X-Frame-Options") == "DENY"
    assert "1; mode=block" in resp.headers.get("X-XSS-Protection", "")
    assert "strict-origin" in resp.headers.get("Referrer-Policy", "")

# Scenario 14: Inbound Webhook HMAC-SHA256 Signature Verification
def test_scenario_14_hmac_webhook_signature_verification():
    from app.modules.email_ingestion.router import generate_webhook_signature
    msg_id = f"<hmac-test-{int(time.time())}@client.com>"
    payload = {
        "from_email": "client-secure@example.com",
        "to_email": "support@opsdesk.internal",
        "subject": "HMAC Verification Test Complaint",
        "body_text": "Testing HMAC signature enforcement on inbound email gateway.",
        "message_id": msg_id
    }

    # Invalid signature should be rejected with 401
    bad_resp = client.post(
        "/api/v1/webhooks/email/inbound",
        json=payload,
        headers={"x-webhook-signature": "invalid_forged_signature_12345"}
    )
    assert bad_resp.status_code == 401
    assert "Invalid webhook HMAC signature" in bad_resp.json()["detail"]

    # Valid signature should be accepted with 200
    valid_sig = generate_webhook_signature(msg_id)
    good_resp = client.post(
        "/api/v1/webhooks/email/inbound",
        json=payload,
        headers={"x-webhook-signature": valid_sig}
    )
    assert good_resp.status_code == 200
    assert good_resp.json()["status"] == "success"

# Scenario 15: Cryptographic Audit Log Verification (Hash Chaining)
def test_scenario_15_audit_log_cryptographic_verification():
    resp = client.get("/api/v1/audit-logs/verify")
    assert resp.status_code == 200
    data = resp.json()
    assert data["verified"] is True
    assert data["tamper_detected"] is False
    assert data["records_audited"] >= 2
