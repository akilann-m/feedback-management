# Opsdesk v2.4: Secure Client Email & Automatic Ticket Management System

**Comprehensive Enterprise Architectural & Implementation Plan (Version 2.0.0)**  
**Design Reference:** Opsdesk v2.4 ("Quiet Craft" Design System)  
**Execution Status:** PRD & Architecture Plan Updated — Awaiting User Approval to Implement  

---

## Executive Navigation Index

This repository contains the complete, verified, enterprise-grade architecture and implementation plan for **Opsdesk**: a secure client email management, automatic ticket-raising, shift handover, and bug resolution platform.

The expanded implementation plan is articulated across the following 10 detailed technical specifications:

| # | Document | Focus Area & Description |
| :-: | :--- | :--- |
| **01** | [PROJECT_OVERVIEW.md](file:///c:/Users/SEC/Desktop/project_management/PROJECT_OVERVIEW.md) | **Expanded PRD & Scope:** 10 core functional requirement areas, 12-item production-readiness checklist, P0/P1/P2 phased scope matrix, stakeholder personas, and operational axioms. |
| **02** | [TECH_STACK_EVALUATION.md](file:///c:/Users/SEC/Desktop/project_management/TECH_STACK_EVALUATION.md) | **Technology Selection:** Multi-criteria comparison of Next.js, FastAPI, NestJS, and Laravel. Selection of Next.js 15+ and Python FastAPI Async Modular Monolith with Celery/Redis queues. |
| **03** | [SYSTEM_ARCHITECTURE.md](file:///c:/Users/SEC/Desktop/project_management/SYSTEM_ARCHITECTURE.md) | **Architecture & Data Flows:** Modular monolith decomposition, asynchronous durable queues, dead-letter queue (DLQ) retries, multi-complaint splitting, and fail-closed ClamAV streams. |
| **04** | [UI_UX_PLAN.md](file:///c:/Users/SEC/Desktop/project_management/UI_UX_PLAN.md) | **UI/UX & Design System:** Opsdesk v2.4 Quiet Craft design tokens, layouts for Overview, 3-Pane Inbox, Tickets, Team & Shifts, Audit Log, and Client Portal (Sarah Jenkins). |
| **05** | [DATABASE_DESIGN.md](file:///c:/Users/SEC/Desktop/project_management/DATABASE_DESIGN.md) | **Database & 13 Logical Entities:** PostgreSQL 16+ DDL schemas, Mermaid ER diagram, Row-Level Security (RLS) policies, partial indexing, and monthly partitioning. |
| **06** | [SECURITY_AND_CONFIDENTIALITY.md](file:///c:/Users/SEC/Desktop/project_management/SECURITY_AND_CONFIDENTIALITY.md) | **Mandatory Security Controls:** Least-privilege RBAC per route, session timeouts & revocation, tiered rate limits, SPF/DKIM verification signals, MIME magic sniffing, and incident runbooks. |
| **07** | [GITHUB_REUSE_ANALYSIS.md](file:///c:/Users/SEC/Desktop/project_management/GITHUB_REUSE_ANALYSIS.md) | **Repository Audit:** Analysis of 7 open-source repositories against expanded requirements (ticket linking, duplicate merge, SLA calendars, queues, license boundaries). |
| **08** | [IMPLEMENTATION_PLAN.md](file:///c:/Users/SEC/Desktop/project_management/IMPLEMENTATION_PLAN.md) | **Roadmap & Priorities:** Clear separation into P0 (Launch Critical), P1 (Operational Improvements), and P2 (Future Enhancements), risk register, and acceptance criteria verification. |
| **09** | [TESTING_AND_DEPLOYMENT.md](file:///c:/Users/SEC/Desktop/project_management/TESTING_AND_DEPLOYMENT.md) | **QA & DevOps:** Multi-tier testing pyramid, synthetic test data policy, multi-stage Dockerfiles, Docker Compose, CI/CD, and backup recovery drill. |
| **10** | [API_AND_INTEGRATION_PLAN.md](file:///c:/Users/SEC/Desktop/project_management/API_AND_INTEGRATION_PLAN.md) | **API & Webhooks:** OpenAPI 3.1 specifications, RFC 7807 problem details, HMAC webhooks, and short-lived presigned S3 evidence upload/download URLs. |

---

## Architectural Highlights

```mermaid
graph LR
    subgraph Ingestion["Inbound & Edge"]
        Email["Client Email"] --> GW["Mail Gateway"]
        GW --> Webhook["FastAPI Webhook Router"]
    end
    subgraph DurableProcessing["Durable Background Workers"]
        Webhook --> Queue["Redis 7+ Broker"]
        Queue --> Parser["MIME & Deduplication Worker"]
        Queue --> Safety["Secret Scrubber & Prompt Guard"]
        Queue --> ClamAV["ClamAV Streaming Scanner"]
        Queue --> NLP["Classification & Multi-Complaint Split"]
    end
    subgraph CoreDomain["Opsdesk Core Operations"]
        Parser --> Tickets["Ticket Lifecycle & Threading"]
        Tickets --> Handover["Team Roster & Shift Handover"]
        Tickets --> SLA["Business Hours SLA Monitor"]
    end
    subgraph Storage["Encrypted Persistence"]
        Tickets --> PG[(PostgreSQL 16+ with RLS)]
        ClamAV --> S3[(Encrypted S3 Private Vault)]
        Queue -.-> DLQ[(Dead-Letter Queue / DLQ)]
    end
```

---

## Implementation Update: Email Notifications & Team Collaboration Active

Opsdesk now includes full enterprise-grade **outbound email notification dispatch**, **inbound email processing**, and **teammate collaboration workflows**.

### 1. Selected Email Provider & Architectural Rationale

* **Provider Selected:** **Universal SMTP Relay with Native Presets for Gmail / Google Workspace & Microsoft 365**
* **Rationale:**
  * **Zero Vendor Lock-in:** By leveraging the RFC 5321/5322 standard with STARTTLS and SSL (`smtplib`, `email.mime`), Opsdesk can communicate seamlessly with Google Workspace, Microsoft 365, Amazon SES, SendGrid, Mailgun, or on-premise postfix relays without heavy proprietary SDK dependencies.
  * **Strict Secrets Isolation:** All credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`) are loaded strictly backend-only via `.env` / Docker secrets and are never exposed to the client or frontend bundles.
  * **Zero-Downtime Mock & Developer Fallback:** If SMTP credentials are omitted (e.g. local offline dev, CI test runners), the service automatically switches to `mock_simulation` mode, recording all outgoing emails in an in-memory outbox (`DATA_STORE` / `email_service.outbox`) for instantaneous inspection without crashing or stalling.

---

### 2. Teammates & Workload Distribution Matrix

Complaints are automatically or manually routed among dedicated team specialists with instant email dispatch and designated backup coverage:

| Teammate | Role | Notification Channel | Specialties | Backup Coverage Specialist |
| :--- | :--- | :--- | :--- | :--- |
| **Dharshan** | Support Lead | `dharshan@opsdesk.internal` | Triage, Incident Escalations, Checkout & Webhooks | **Rohit** |
| **Rohit** | Technical Specialist | `rohit@opsdesk.internal` | SAML SSO, Auth, Backend APIs | **Dharshan** |
| **Yokesh** | Cloud & Security Specialist | `yokesh@opsdesk.internal` | TLS Certificates, Infrastructure & DNS, Hardening | **Saravanan** |
| **Saravanan** | Operations Lead | `saravanan@opsdesk.internal` | Operational Escalations, Shift Logistics | **Yokesh** |
| **Keerthana** | Escalations Specialist | `keerthana@opsdesk.internal` | P1 High Urgency, Critical Resolution Proof | **Dharshan** |

---

### 3. Email-to-Ticket Automation & Collaborative Features

1. **Incoming Support Mailbox Configuration:**
   - Admin-configurable incoming support mailbox (`support@opsdesk.internal`) with provider support for Google Workspace/Gmail, Microsoft 365, or standard IMAP.
   - Live handshake testing (`POST /api/v1/notifications/test-mailbox-connection`) and manual sync trigger (`POST /api/v1/notifications/sync-mailbox`).
2. **Automated Bug Analysis & Specialist Routing:**
   - Single incoming email creates exactly one complaint ticket (`1 email -> 1 ticket`).
   - Emails mentioning Checkout/Webhooks route to **Dharshan**.
   - Emails mentioning Auth/SSO/SAML route to **Rohit**.
   - Emails mentioning Infrastructure/TLS/Certificates route to **Yokesh**.
   - Low-confidence or ambiguous inquiries are placed in the **Unassigned Human Triage Queue** without dropping the email.
3. **Reply Threading:**
   - Automatic threading via subaddressing (`support+tk-{token}@...`) and subject line matching (`Re: [TCK-00142] ...`), appending customer messages to existing tickets as comments.
4. **Shared Notification Watchers (CC Recipients):**
   - Support for CC recipients on tickets (`POST /api/v1/tickets/{id}/recipients`).
   - All CC watchers automatically receive updates on status changes, comments, and priority escalations.
5. **Absence Coverage & Designated Backup Handover:**
   - When a specialist changes status to `offline` or `on_leave`, their active queue is summarized and an immediate handover notification is dispatched to their designated backup specialist.
   - Handover preview endpoint: `GET /api/v1/shifts/handover/preview?user_id={id}`.
6. **Anti-Loop Suppression:**
   - Automatic loop detection suppresses automated bounce notices, auto-replies (`Auto-Submitted: auto-generated`), and system circular emails.
7. **Zero-Trust ClamAV Attachment Scanning:**
   - Every file attachment is scanned before storage; infected or unscanned files are strictly locked.

---

### 4. Setup & Quickstart Guide

#### A. Configure Environment Variables
Copy the template configuration:
```bash
cp backend/.env.example backend/.env
```

#### B. Gmail / Google Workspace Setup
1. Log into your Google Account and navigate to **Security** > **2-Step Verification**.
2. Scroll to **App passwords** (or visit `https://myaccount.google.com/apppasswords`).
3. Generate an app password for "Opsdesk" (16 characters, e.g. `abcd efgh ijkl mnop`).
4. Set in your `.env`:
   ```ini
   EMAIL_PROVIDER=gmail
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USE_TLS=true
   SMTP_USERNAME=your-email@your-domain.com
   SMTP_PASSWORD=your-16-character-app-password
   EMAIL_FROM_ADDRESS=notifications@your-domain.com
   INCOMING_MAILBOX_ADDRESS=support@your-domain.com
   ```

#### C. Running Automated Verification Tests
Run the comprehensive test suite (31 automated tests passing 100%):
```bash
python -m pytest backend/tests
```

#### D. Starting the Application Locally
**Backend API (Port 8001):**
```bash
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
```

**Frontend Client (Port 5173):**
```bash
cd frontend
npm run dev
```

---

### 5. Verified Test Suite Summary

All 31 automated test scenarios pass with 100% compliance:
- **Core API & Priority AI:** `test_api.py` (9 tests)
- **Email Notifications Engine:** `test_email_notifications.py` (10 tests)
- **Email-to-Ticket & Collaboration Scenarios:** `test_email_automation_scenarios.py` (12 tests)
  1. `test_scenario_1_mailbox_configuration_api`: Verified (Incoming/Outgoing separated, credentials shielded)
  2. `test_scenario_2_email_ingestion_creates_single_ticket`: Verified (1 email -> 1 ticket)
  3. `test_scenario_3_email_threading_appends_comment`: Verified (Subject & token reply threading)
  4. `test_scenario_4_module_based_specialist_routing`: Verified (Dharshan, Rohit, Yokesh routing)
  5. `test_scenario_5_low_confidence_fallback_routes_to_unassigned`: Verified (Human triage review queue)
  6. `test_scenario_6_attachments_scanned_and_recorded`: Verified (ClamAV verification)
  7. `test_scenario_7_assignment_and_reassignment_notifications`: Verified (Assignee & CC dispatch)
  8. `test_scenario_8_cc_watchers_management_and_alerts`: Verified (Watcher management & updates)
  9. `test_scenario_9_absence_coverage_alerts_backup`: Verified (Absence handover alert to backup specialist)
  10. `test_scenario_10_anti_loop_email_suppression`: Verified (Loop and circular bounce detection)
  11. `test_scenario_11_sync_mailbox_endpoint`: Verified (Manual & cron poll cycle)
  12. `test_scenario_12_schema_preservation_and_integrity`: Verified (In-memory DATA_STORE integrity preserved)

