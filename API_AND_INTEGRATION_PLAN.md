# API Specification & Integration Plan

**Document Version:** 1.0.0  
**Status:** RESTful & Webhook API Specification  
**Format Standard:** OpenAPI 3.1 / RFC 7807 Problem Details  
**Parent Document:** [PROJECT_OVERVIEW.md](file:///c:/Users/SEC/Desktop/project_management/PROJECT_OVERVIEW.md)  
**Confidentiality Level:** Highly Confidential / Enterprise Internal  

---

## 1. API Standards, Protocol & Headers

All **Opsdesk** HTTP API endpoints strictly follow RESTful design conventions, strict TLS 1.3 encryption, and standard enterprise headers:

* **Base URL:** `https://api.opsdesk.internal/api/v1`
* **Content Negotiation:** `application/json; charset=utf-8`
* **Authentication:** `Authorization: Bearer <JWT_ACCESS_TOKEN>` for agents; `X-Webhook-Signature: sha256=<HMAC_HEX>` for external inbound webhooks.
* **Idempotency Header:** `Idempotency-Key: <UUIDv4>` supported on all mutating POST/PUT requests to prevent duplicate execution during network retries.
* **Standard Error Representation:** Conforms strictly to **RFC 7807 (Problem Details for HTTP APIs)**:
```json
{
  "type": "https://opsdesk.internal/errors/duplicate-message",
  "title": "Duplicate Inbound Message",
  "status": 409,
  "detail": "Message with RFC 2822 Message-ID <msg-123@client.com> has already been ingested.",
  "instance": "/api/v1/webhooks/email/inbound",
  "code": "EMAIL_DUPLICATE_HASH",
  "timestamp": "2026-10-12T10:45:00Z"
}
```

---

## 2. Inbound Email Webhook Specification

### `POST /api/v1/webhooks/email/inbound`
Receives inbound transactional email payloads from authorized email gateways (Postmark, SendGrid Inbound Parse, Brevo).

#### Request Headers
* `Content-Type: application/json`
* `X-Webhook-Signature: sha256=a7b9c1d2e3f4...` (HMAC computed over request body using shared channel secret)
* `X-Timestamp: 1776000000`

#### Request Body Payload Schema
```json
{
  "message_id": "<20261012.091522.apex.support@apexglobal.com>",
  "from_email": "sarah.jenkins@apexglobal.com",
  "from_name": "Sarah Jenkins",
  "to_email": "support+tk-a7b9c1d2e3f4@opsdesk.internal",
  "subject": "Payment checkout error on EU gateway",
  "body_text": "When clients checkout via Visa or Mastercard 3D Secure, the response webhook times out.\nAPI Key used: ak_test_12345",
  "body_html": "<p>When clients checkout via Visa or Mastercard 3D Secure...</p>",
  "headers": {
    "In-Reply-To": null,
    "References": null,
    "SPF": "Pass",
    "DKIM": "Pass"
  },
  "attachments": [
    {
      "name": "checkout_error_capture.png",
      "content_type": "image/png",
      "size_bytes": 1887436,
      "base64_content": "iVBORw0KGgoAAAANSUhEUgAA..."
    }
  ]
}
```

#### Responses
* `200 OK`: Message received and enqueued for background processing.
```json
{
  "status": "success",
  "inbound_id": "7f8b9c1d-2e3f-4a5b-6c7d-8e9f0a1b2c3d",
  "idempotent_duplicate": false
}
```
* `401 Unauthorized`: Invalid HMAC signature or timestamp expired (> 300s clock skew).
* `422 Unprocessable Entity`: Malformed JSON or missing required RFC headers.

---

## 3. Core Ticket Management Endpoints

### 3.1 List Tickets (With Filtering & SLA Indicators)
`GET /api/v1/tickets`

#### Query Parameters
* `status` (optional): `open`, `assigned`, `in_progress`, `pending_client`, `resolved`, `closed`
* `priority` (optional): `p1_critical`, `high`, `medium`, `low`
* `assignee_id` (optional): UUID of assigned specialist
* `client_id` (optional): UUID of client organization
* `search` (optional): Free-text search string (searches subject, ticket_number)
* `page` (default: 1), `limit` (default: 20, max: 100)

#### Response (200 OK)
```json
{
  "data": [
    {
      "id": "1d751e8c-84a0-4a4a-84fc-67363fa9c3a2",
      "ticket_number": "TCK-00142",
      "subject": "Payment checkout error during checkout webhook",
      "client": {
        "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
        "name": "Apex Global",
        "contact_name": "Sarah Jenkins",
        "tier": "enterprise_priority"
      },
      "priority": "p1_critical",
      "status": "in_progress",
      "assignee": {
        "id": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
        "full_name": "Marcus Vance",
        "initials": "MV"
      },
      "sla": {
        "first_response_due_at": "2026-10-12T11:00:00Z",
        "minutes_remaining": 18,
        "is_breached": false
      },
      "updated_at": "2026-10-12T10:42:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total_records": 38,
    "total_pages": 2
  }
}
```

---

### 3.2 Get Ticket Details & Workspace Context
`GET /api/v1/tickets/{ticket_id}`

#### Response (200 OK)
```json
{
  "id": "1d751e8c-84a0-4a4a-84fc-67363fa9c3a2",
  "ticket_number": "TCK-00142",
  "ticket_token": "tk-a7b9c1d2e3f4",
  "subject": "Payment checkout error during checkout webhook",
  "description": "When clients checkout via Visa or Mastercard 3D Secure, the response webhook from our EU gateway times out at exactly 30,000ms. Affected 14 checkout sessions between 09:00 and 11:30 UTC today.",
  "priority": "p1_critical",
  "status": "in_progress",
  "client": {
    "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
    "name": "Apex Global",
    "account_manager": "David Kim"
  },
  "assignee": {
    "id": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
    "full_name": "Marcus Vance",
    "role": "support_lead"
  },
  "priority_assessment": {
    "calculated_priority": "p1_critical",
    "severity": 5,
    "urgency": 5,
    "business_impact": 5,
    "reasoning": "High financial transaction impact on core payment checkout pipeline affecting European customers."
  },
  "evidence_artifacts": [
    {
      "id": "e1f2a3b4-c5d6-7e8f-9a0b-1c2d3e4f5a6b",
      "file_name": "checkout_session_error_capture.png",
      "file_size_bytes": 1887436,
      "mime_type": "image/png",
      "scan_status": "verified",
      "scan_verdict": "clean"
    },
    {
      "id": "e2f3a4b5-c6d7-8e9f-0a1b-2c3d4e5f6a7b",
      "file_name": "screen_recording_repro_full.mp4",
      "file_size_bytes": 14889779,
      "mime_type": "video/mp4",
      "scan_status": "verified",
      "scan_verdict": "clean"
    }
  ],
  "comments": [
    {
      "id": "c1d2e3f4-a5b6-7c8d-9e0f-1a2b3c4d5e6f",
      "author_type": "client",
      "author_name": "Sarah Jenkins",
      "is_internal": false,
      "body_markdown": "Could you kindly confirm the last 4 digits of the card used?",
      "created_at": "2026-10-12T09:30:00Z"
    },
    {
      "id": "c2d3e4f5-a6b7-8c9d-0e1f-2a3b4c5d6e7f",
      "author_type": "agent",
      "author_name": "Marcus Vance",
      "is_internal": true,
      "body_markdown": "Investigated gateway logs: found 504 Gateway Timeout from IP 194.28.12.4. Preparing patch.",
      "created_at": "2026-10-12T09:45:00Z"
    }
  ]
}
```

---

### 3.3 Add Comment (Client Reply vs Internal Note)
`POST /api/v1/tickets/{ticket_id}/comments`

#### Request Body
```json
{
  "body_markdown": "Internal triage note: confirmed upstream bank outage.",
  "is_internal": true
}
```

#### Response (201 Created)
Returns created comment entity with automatic secret scrubbing applied.

---

## 4. Shift & Handover Endpoints

### 4.1 Get Shift Coverage Status
`GET /api/v1/shifts/coverage`

#### Response (200 OK)
```json
{
  "on_duty_count": 8,
  "total_rostered": 11,
  "open_tickets_covered_pct": 100,
  "next_handover_in_minutes": 96,
  "active_specialists": [
    {
      "id": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
      "name": "Marcus Vance",
      "role": "Support Lead",
      "availability": "available",
      "assigned_tickets": 4,
      "avg_resolution_minutes": 18
    },
    {
      "id": "c3d4e5f6-a7b8-9c0d-1e2f-3a4b5c6d7e8f",
      "name": "Elena Rostova",
      "role": "Technical Specialist",
      "availability": "on_break",
      "assigned_tickets": 6,
      "break_minutes_remaining": 15
    }
  ]
}
```

---

### 4.2 Execute Atomic Shift Handover
`POST /api/v1/shifts/handover`

#### Request Body
```json
{
  "to_user_id": "c3d4e5f6-a7b8-9c0d-1e2f-3a4b5c6d7e8f",
  "ticket_ids": [
    "1d751e8c-84a0-4a4a-84fc-67363fa9c3a2",
    "2e862f9d-95b1-5b5b-95fd-78474ab0d4b3"
  ],
  "handover_notes": "Acme Corp billing check needs immediate follow-up at 3:00 PM."
}
```

#### Response (200 OK)
```json
{
  "status": "success",
  "handover_id": "9a0b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d",
  "transferred_tickets_count": 2,
  "audit_event_logged": true
}
```

---

## 5. Evidence Vault & Presigned URLs

### 5.1 Request Upload Intent (Presigned S3 PUT URL)
`POST /api/v1/evidence/upload-intent`

#### Request Body
```json
{
  "ticket_id": "1d751e8c-84a0-4a4a-84fc-67363fa9c3a2",
  "file_name": "repro_screen_recording.mp4",
  "mime_type": "video/mp4",
  "size_bytes": 14889779
}
```

#### Response (200 OK)
```json
{
  "attachment_id": "e2f3a4b5-c6d7-8e9f-0a1b-2c3d4e5f6a7b",
  "upload_url": "https://s3.opsdesk.internal/opsdesk-evidence/quarantined/e2f3a4b5...?X-Amz-Signature=...",
  "expires_in_seconds": 300,
  "required_headers": {
    "Content-Type": "video/mp4"
  }
}
```

---

### 5.2 Request Download URL (Presigned S3 GET URL)
`GET /api/v1/evidence/{attachment_id}/download-url`

#### Response (200 OK)
```json
{
  "attachment_id": "e2f3a4b5-c6d7-8e9f-0a1b-2c3d4e5f6a7b",
  "file_name": "repro_screen_recording.mp4",
  "download_url": "https://s3.opsdesk.internal/opsdesk-evidence/verified/e2f3a4b5...?X-Amz-Signature=...",
  "expires_in_seconds": 900,
  "scan_verdict": "clean"
}
```
*Note: If `scan_verdict != 'clean'`, endpoint returns `403 Forbidden` with RFC 7807 problem details explaining that file is quarantined.*

---

## 6. Immutable Audit Log Endpoints

### 6.1 Query Audit Logs
`GET /api/v1/audit-logs`

#### Query Parameters
* `action_category` (optional): `ticket_updates`, `shift_handovers`, `settings_changes`
* `entity_id` (optional): Filter by ticket UUID or user UUID
* `start_time`, `end_time`: ISO-8601 timestamps
* `page`, `limit`

#### Response (200 OK)
```json
{
  "data": [
    {
      "id": "a1b2c3d4-0001-4000-8000-000000000001",
      "timestamp": "2026-10-12T09:15:22Z",
      "person": {
        "id": "b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e",
        "name": "Marcus Vance",
        "role": "Tier 2 Support"
      },
      "action_taken": "Updated ticket status to In Progress on #TCK-00142",
      "item_affected": "#TCK-00142 (Payment error)",
      "status": "completed"
    },
    {
      "id": "a1b2c3d4-0002-4000-8000-000000000002",
      "timestamp": "2026-10-12T08:42:10Z",
      "person": {
        "id": "d4e5f6a7-b8c9-0d1e-2f3a-4b5c6d7e8f9a",
        "name": "Sarah Jenkins",
        "role": "Morning Shift Lead"
      },
      "action_taken": "Handed over 3 active tickets to Elena Rostova",
      "item_affected": "Shift Handover",
      "status": "verified"
    }
  ],
  "total_records": 142
}
```

### 6.2 Export Audit Log as CSV
`GET /api/v1/audit-logs/export.csv`
Returns streaming CSV download of filtered audit logs with cryptographically verified row timestamps.
