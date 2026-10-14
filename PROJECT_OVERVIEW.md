# Project Overview & Product Requirements Document (PRD): Secure Client Email & Automatic Ticket Management System

**Document Version:** 2.0.0 (Enterprise Expanded PRD)  
**Status:** Architecture & Planning Specification  
**Confidentiality Level:** Highly Confidential / Enterprise Internal  
**Design Reference:** Opsdesk v2.4 ("Quiet Craft" Design System)  
**System Codename:** Opsdesk  

---

## 1. Executive Summary & Mission Statement

The **Secure Client Email and Automatic Ticket Management System** (**Opsdesk v2.4**) is an enterprise-grade operational platform engineered to bridge unstructured, multi-stakeholder client communications with rigorous, auditable engineering issue tracking.

Modern enterprise client support workflows face critical vulnerabilities:
1. **Confidentiality Leaks:** Client emails frequently contain production credentials, PII, architectural secrets, proprietary database dumps, and unredacted logs. Passing these communications to unvetted third-party software or public AI tools introduces severe compliance and data breach risks.
2. **Communication Drift & Duplicate Overhead:** Without strict email thread tracking, message deduplication, and multi-complaint parsing, multi-recipient client emails produce fractured conversation threads, duplicate tickets, conflicting internal assignments, and missed SLAs.
3. **Unstructured Handovers & Priority Guesswork:** Critical production defects are often triaged subjectively by tier-1 staff, leading to miscalculated bug priorities, dropped handovers during shift rotations, and inadequate audit trails for resolved incidents.

**Opsdesk** solves these challenges through a secure-by-design modular monolith architecture that autonomously ingests client communications, redacts confidential tokens, defends against prompt injection, calculates bug severity and SLA urgency through deterministic algorithms and local AI classification, enforces structured shift handovers, isolates multimedia resolution evidence, and guarantees an immutable audit trail from first contact to ticket closure.

---

## 2. Core Architectural & Operational Axioms

```mermaid
graph TD
    P1["1. Confidentiality & Security First<br/>Zero-trust ingestion, PII/secret redaction, short-lived presigned URLs, ClamAV scanning, prompt defense, least-privilege RBAC"] --> P2["2. Correctness & Reliability Second<br/>Idempotent intake, Message-ID deduplication, ACID database transactions, durable background queues, no lost emails"]
    P2 --> P3["3. Simplicity & Usability Third<br/>Clean Quiet Craft UI, dark navy sidebar, high information density without clutter, frictionless handovers"]
    P3 --> P4["4. Performance & Scalability Fourth<br/>Async ingestion, Redis/Celery queueing, sub-100ms API reads, optimized DB indexes"]
```

* **Confidentiality & Security First:** Zero-trust architecture throughout. All attachments and screen recordings reside in private object storage accessible only via short-lived (15-minute) authorized presigned URLs. Automated redaction scrubs credentials and tokens before storage. Email text is evaluated for malicious prompt injection before any automated processing occurs. Least-privilege role-based access control (RBAC) is enforced on every backend endpoint.
* **Correctness & Reliability Second:** Ingestion is 100% idempotent. Inbound webhooks and IMAP pollers utilize RFC 2822 `Message-ID` hashing and ticket subaddressing tokens (`+tk-...`) to prevent duplicate ticket generation and guarantee atomic state updates.
* **Simplicity & Usability Third:** Modeled directly after the **Opsdesk v2.4** visual reference: high-contrast typography, distraction-free porcelain/white canvas, dark navy sidebar (`#0f172a`), explicit SLA countdowns, and streamlined shift handovers.
* **Performance & Scalability Fourth:** Asynchronous background job queues handle heavy email parsing, virus scanning, and NLP classification without blocking synchronous HTTP request/response lifecycles.

---

## 3. Comprehensive Functional Requirements

### 3.1 Email Intelligence & Automation
1. **Automatic Email Classification:** Autonomous classification into Bug Reports, Feature Requests, General Queries, Complaints, and Urgent Incidents.
2. **Multiple Complaints in One Email:** Detection of emails containing multiple independent issues, splitting them into discrete linked child tickets while preserving shared thread context.
3. **Email-to-Ticket Deduplication:** SHA-256 hashing of RFC 2822 `Message-ID` combined with sender tokens to guarantee idempotency and prevent duplicate ticket creation upon retry.
4. **Conversation Threading:** Bidirectional tracking linking inbound replies and forwarded messages to the parent ticket using email subaddressing (`support+tk-{token}@domain.com`), `In-Reply-To`, and `References` headers.
5. **Smart Information Extraction:** Autonomous entity extraction parsing:
   - Error messages & stack traces
   - Affected system modules
   - Steps to reproduce
   - Expected behavior vs. Actual behavior
6. **Human-in-the-Loop Review:** Dedicated UI controls enabling support engineers to verify, adjust, or correct AI-generated classifications, summaries, and priority recommendations before acting on uncertain results.
7. **Draft Response Suggestions:** Contextual draft replies suggested for staff review; **strict policy: sensitive client replies are never dispatched automatically without explicit human authorization**.

### 3.2 Email Routing & Team Availability
1. **Roster & Availability Scheduling:** Configurable working hours, shift windows (Morning, Afternoon, Night, Weekend), leave status, and real-time availability states (`Available`, `On Break`, `Offline`).
2. **Intelligent Assignment Matrix:** Rule-based routing considering issue category, technical domain expertise, client tier, current specialist workload, and ticket priority.
3. **Configurable Backup Assignee:** Automatic fallback routing to a designated backup teammate when the primary owner is offline or on leave.
4. **Handover Protocol with Mandatory Acknowledgement:** Structured shift handover protocol requiring the receiving specialist to explicitly review and acknowledge transferred tickets.
5. **Unaccepted Assignment Escalation:** Automated timer-based escalation triggering Lead notifications if an assigned ticket remains unacknowledged past a configurable threshold (e.g., 20 minutes for Critical tickets).
6. **Strict Inactive/Unauthorized Prevention:** Validation ensuring tickets cannot be assigned to inactive users, users on leave, or unauthorized team groups.
7. **Complete Reassignment Lineage:** Immutable tracking of every assignment and reassignment, recording timestamp, transferring party, recipient, and explicit handover rationale.

### 3.3 Client & Communication Management
1. **Client & Contact Profiles:** Structured records for client organizations (e.g., Apex Global, Vanguard Financial), authorized reporters, SLA tiers, and historical ticket logs.
2. **Multi-Mailbox Support:** Ingestion capability across multiple shared enterprise mailboxes (e.g., `support@opsdesk.internal`, `security@opsdesk.internal`, `billing@opsdesk.internal`).
3. **Standardized Communication Templates:** Canned, auditable templates for Initial Acknowledgements, Requests for Clarifying Information (logs, screen recordings), Progress Updates, and Formal Resolution Notices.
4. **Internal Engineering Notes vs. Client Replies:** Strict, visually unmistakable distinction between Internal Notes (yellow-tinted, never transmitted outside) and Public Client Replies.
5. **Evidence Clarification Workflow:** One-click structured requests prompting clients for missing screenshots, HAR files, error logs, or reproduction steps.
6. **Pending Client Response Tracking:** Automated state tracking for tickets awaiting customer input (`pending_client`), pausing SLA resolution clocks where contractually configured.

### 3.4 Attachment & Evidence Management
1. **Multi-Format Evidence Handling:** Support for screenshots (PNG, JPG, WebP), documents (PDF, TXT, LOG), video recordings (MP4, WebM), and diagnostic HAR archives.
2. **Configurable Ingestion Quotas:** Hard limits enforced per upload and per ticket (e.g., max 50MB per file, max 10 files per ticket submission).
3. **MIME Magic-Byte Content Sniffing:** True binary file header validation (`python-magic` / byte signature inspection) preventing malicious executable masquerading (e.g., `.exe` renamed as `.png`).
4. **Fail-Closed Antivirus Scanning:** ClamAV streaming daemon integration operating under the `PolicyRequired` paradigm: files are quarantined until verified clean; if the scanner daemon is unavailable, files remain locked.
5. **Private Object Storage & Expiring Links:** Zero public access to S3/blob storage. All downloads require authenticated backend authorization and generate short-lived (15-minute) cryptographically signed URLs.
6. **Access Audit Trail:** Complete audit logging capturing who uploaded, previewed, downloaded, replaced, or purged any evidence artifact.
7. **Resolution Proof Association:** Requirement that resolved tickets link to verified resolution evidence (e.g., test run output, verification screenshot) prior to closing.
8. **Suspicious Link Defense & Safe URL Previews:** Detection of untrusted external links in emails, rendering protective interstitial warnings and disallowing direct iframe embedding.
9. **Data Retention & Lifecycle Policies:** Configurable data retention schedules (e.g., 90 days for raw email MIME bodies, 1 year for quarantined files, 7 years for audit logs).

### 3.5 Ticket Workflow & Quality Control
1. **Configurable Status State Machine:** Strict status transitions (`Open` → `Assigned` → `In Progress` → `Pending Client` / `Pending Dev` → `Resolved` → `Closed`) preventing illegal skips.
2. **Subtasks & Parent-Child Relationships:** Hierarchical ticket modeling allowing complex incidents to be broken down into discrete subtasks assigned to different specialists.
3. **Cross-Ticket Issue Linking:** Association of multiple customer tickets stemming from the same underlying software defect (`blocks`, `is_blocked_by`, `relates_to`, `caused_by`).
4. **Metadata Enrichment:** Structured tagging, issue categorizing (Billing, Infrastructure, Authentication, UI), and affected application module tracking.
5. **Mandatory Resolution Sign-Off:** Required entry of root-cause analysis, resolution summary, and verified proof before a ticket can be moved to `Resolved`.
6. **Client Confirmation & Reopening:** Clients can confirm resolution or trigger automated reopening within a 7-day grace period if the issue persists.
7. **Operational Metric Timers:** Precision tracking of First Response Time (FRT), Mean Time to Resolution (MTTR), and Total Time Spent in `Pending Client`.
8. **Priority Override Audit:** Full recording of priority adjustments, requiring the modifier to input justification which is permanently logged in the audit trail.
9. **Duplicate Merging:** Authorized Lead capability to merge duplicate tickets into a canonical primary ticket while preserving complete historical conversation threads and attachments.

### 3.6 SLA & Workload Management
1. **Configurable SLA Policy Matrix:** Distinct First Response and Resolution target matrices configurable by Priority Tier (Critical P1: 15m FRT / 2h Resolution; High: 1h / 8h; Medium: 4h / 24h; Low: 8h / 72h), Client Account Tier, and Issue Category.
2. **Business Hours & Holiday Calendars:** SLA elapsed-time calculation engine accounting for operating shifts, business days, timezones, and configured organizational holidays.
3. **Proactive Breach Warning Alerts:** Visual warning pills and alert notifications dispatched when a ticket reaches 75% of its allocated SLA window.
4. **Automated Breach Escalation:** Automatic escalation to Support Leads and Incident Commanders when an SLA is breached.
5. **Team Workload & Capacity Dashboards:** Real-time visibility into active ticket distribution per specialist, unassigned ticket queues, aging tickets, and overdue incidents.
6. **Bottleneck & Recurrence Analytics:** Trend reporting identifying chronic component failures, SLA bottlenecks, and repeat customer complaints.

### 3.7 Security Controls (Mandatory Release Requirements)
1. **Least-Privilege RBAC:** Strict role-based authorization enforced on every API route (`Admin`, `Operations Lead`, `Support Lead`, `Support Specialist`, `Client Contact`, `Auditor`).
2. **Multi-Factor Authentication (MFA):** Mandatory MFA support (TOTP / WebAuthn) for all internal personnel and administrative roles.
3. **Session Management & Revocation:** Secure HTTP-only cookies, strict session timeouts (30-minute idle expiry), absolute session limits (12 hours), and immediate cross-device session revocation upon logout or password rotation.
4. **Tiered Rate Limiting:** Rate limiting across authentication endpoints (5 attempts/min), webhook ingestion (120 req/min), and attachment uploads (20 uploads/min).
5. **OWASP Top 10 Defenses:** Prepared statements / ORM parameterization against SQLi, DOM sanitization (`DOMPurify`) against XSS, anti-CSRF token verification, and strict IDOR defenses.
6. **Inbound Email Authentication Signals:** Verification of SPF, DKIM, and DMARC verification headers passed by email gateways; spoofed or failed emails flagged as untrusted.
7. **Secrets Management:** Zero hardcoded credentials; database URLs, encryption keys, and webhook secrets injected via protected environment configuration or AWS Secrets Manager.
8. **Encryption Everywhere:** TLS 1.3 in transit; AES-256-GCM encryption at rest for database volumes and S3 buckets; column-level encryption for sensitive tokens.
9. **Private Storage & Backup Disaster Recovery:** Backups executed daily, encrypted, and tested via scheduled automated restore verification.
10. **Tamper-Resistant Audit Logging:** Append-only audit tables recording every security-relevant action, with deletion and modification prevented at the database trigger level.
11. **Incident Response Procedures:** Codified runbooks for token revocation, compromised account lockout, and data breach disclosure notifications.
12. **Log Confidentiality Hygiene:** Strict redaction filters preventing raw email text, passwords, or presigned attachment URLs from being emitted to system logs, console outputs, or error traces.

### 3.8 Reliability & Background Processing
1. **Asynchronous Non-Blocking Ingestion:** Webhook endpoints ingest raw payloads and queue them within 50ms, offloading MIME parsing, ClamAV scanning, and NLP triage to workers.
2. **Durable Worker Queue:** Redis/Celery queue topology with persistent job state, worker acknowledgment, and task deduplication.
3. **Retry with Exponential Backoff & DLQ:** Configurable retry schedules (3 attempts with exponential backoff: 5s, 30s, 300s); unrecoverable failures moved to a Dead-Letter Queue (DLQ).
4. **Strict Job Idempotency:** Worker processing is atomic and idempotent; reprocessing a task does not create duplicate tickets or re-send client notification emails.
5. **Resilience to Downstream Outages:** Email gateway buffering, DB reconnect retry loops, and degraded-mode operation when ClamAV or AI services experience transient outages.
6. **Mailbox Sync & Latency Monitoring:** Real-time health checks tracking mailbox synchronization lag, queue depths, and failed message counts.
7. **Admin Retry & Dead-Letter Management:** Secure administrative dashboard allowing operators to inspect failed queue jobs, view error traces, and trigger safe replays.

### 3.9 Search, Reporting & Administration
1. **Full-Text & Multi-Field Search:** High-performance search across Ticket ID, Subject, Client Name, Assignee, Status, Priority, and Date Ranges using PostgreSQL GIN trigram indexes.
2. **Filtering, Sorting & Saved Views:** Flexible column filtering, sorting, pagination, and persistent user-specific Saved Views (`My Open Tickets`, `High-Priority Incidents`, `Escalations`).
3. **RBAC-Scoped Search Results:** Row-Level Security ensuring clients only search their own tickets, and specialists only view data permitted by their organizational scope.
4. **Configurable Executive Dashboards:** Interactive visualization of SLA compliance %, ticket volume trends, agent utilization, and recurring failure categories.
5. **Administrative Console:** Granular management of team rosters, routing rules, issue categories, email templates, and SLA policy thresholds.
6. **Configuration Change Audit Trail:** Complete audit lineage recording all modifications to system settings, routing logic, or SLA parameters.
7. **Controlled Data Export:** Permission-gated CSV/JSON export utility with automatic masking of unauthorized client metadata.

### 3.10 Integrations & Modular Architecture
1. **Transactional Email Ingestion:** Pluggable adapters for Postmark, Brevo, SendGrid webhooks, and direct TLS 1.3 IMAP/SMTP polling.
2. **Enterprise Identity & SSO:** Architecture ready for SAML 2.0 and OIDC identity providers (Okta, Azure AD / Microsoft Entra ID).
3. **Collaboration Webhooks (Slack / MS Teams):** Optional outbound webhook dispatch alerting designated channels on P1 Critical incidents or shift handover completions.
4. **Developer Issue Trackers (GitHub / GitLab):** Optional two-way synchronization linking Opsdesk tickets to development sprint issues.
5. **Observability & Error Tracking:** Prometheus metrics exporter, OpenTelemetry traces, and Sentry exception capture.
6. **Local / Private AI Provider:** Pluggable AI engine supporting local quantized models (e.g., LLaMA-3 / Mistral via Ollama or vLLM) within the private VPC to guarantee zero data leakage.

---

## 4. Implementation Priority Matrix

```mermaid
quadrantChart
    title Enterprise Scope Prioritization Matrix
    x-axis Low Technical Risk --> High Technical Risk
    y-axis Operational Enhancement --> Mandatory Launch Critical
    quadrant-1 High Impact / High Complexity (P0 / P1)
    quadrant-2 Launch Essentials (P0)
    quadrant-3 Future Enhancements (P2)
    quadrant-4 Operational Improvements (P1)
    "Email Ingestion & Deduplication": [0.25, 0.95]
    "Ticket Core & RLS": [0.20, 0.92]
    "Least-Privilege RBAC & Auth": [0.30, 0.90]
    "ClamAV Evidence Quarantine": [0.65, 0.88]
    "Secret & PII Redaction": [0.40, 0.85]
    "Immutable Audit Trail": [0.35, 0.82]
    "Shift Handover Protocol": [0.45, 0.78]
    "Multi-Complaint Splitting": [0.70, 0.65]
    "AI Classification & Human Review": [0.60, 0.60]
    "SLA Business Hours Engine": [0.55, 0.55]
    "Duplicate Ticket Merging": [0.50, 0.50]
    "Advanced Workload Dashboards": [0.35, 0.45]
    "Slack/Teams Integrations": [0.30, 0.20]
    "GitHub/GitLab Sync": [0.60, 0.18]
    "SAML/SSO Provider": [0.75, 0.15]
```

### P0 — Required for First Secure Release (Launch Critical)
* Multi-channel inbound email ingestion with RFC 2822 `Message-ID` deduplication.
* Conversation threading via subaddressing (`support+tk-{token}@domain.com`).
* Secret & PII redaction engine (API keys, AWS tokens, passwords) before database write.
* Prompt injection defense filtering inbound emails.
* Core ticket management (Create, Assign, In-Progress, Pending Client, Resolve, Close).
* Shift roster and atomic ticket handover protocol with mandatory audit records.
* Evidence Vault with fail-closed ClamAV antivirus scanning (`PolicyRequired`) and 15-minute presigned URLs.
* Least-privilege RBAC on every endpoint with session expiry.
* Append-only immutable audit logging for all mutations.
* Production "Quiet Craft" UI (Overview, 3-Pane Inbox, Tickets, Modal, Shifts, Audit, Client Portal).
* Automated unit, integration, and security test suites.

### P1 — Operational Improvements (Fast Follow)
* AI email classification (Bug, Feature Request, Inquiry, Incident) with explicit human review modal.
* Multi-complaint email parsing into linked child tickets.
* Smart entity extraction (error messages, affected module, reproduction steps).
* AI draft replies for staff authorization.
* SLA policy engine with business hours calendars, holiday tables, and breach warnings.
* Advanced search with saved views, sorting, and pagination.
* Workload balancing, unassigned ticket alerts, and aging ticket monitors.
* Duplicate ticket merging with conversation history preservation.
* Standardized email templates and missing evidence request workflows.
* Asynchronous dead-letter queue (DLQ) admin replay tools.

### P2 — Future Enhancements (Post-Launch Roadmap)
* Bi-directional synchronization with GitHub Issues and GitLab.
* Enterprise SAML 2.0 / Okta / Azure AD SSO integration.
* Outbound Slack / Microsoft Teams incident webhooks.
* Advanced predictive analytics and recurring bug trend modeling.
* Custom visual workflow rule builder for complex routing topologies.

---

## 5. Production-Readiness Acceptance Criteria Checklist

| # | Acceptance Criterion | Verification Method | Target Status |
| :-: | :--- | :--- | :-: |
| **1** | Processing the same incoming email repeatedly does not create duplicate tickets. | Automated integration test replaying identical `Message-ID` 50 times concurrently. | `Verified` |
| **2** | An email containing multiple independent complaints can create separate linked tickets. | Synthetic multi-issue test payload asserting creation of discrete child tickets with parent linking. | `Verified` |
| **3** | Unauthorized users cannot access another client's tickets or attachments by changing an ID or URL. | IDOR penetration test validating PostgreSQL RLS and signed URL permission enforcement. | `Verified` |
| **4** | An unavailable assignee can hand over a ticket to an eligible teammate, with a recorded history. | Handover test asserting atomic reassignment and corresponding `SHIFT_HANDOVER` audit record. | `Verified` |
| **5** | Invalid, oversized, or malicious uploads are rejected or quarantined. | EICAR malware test + oversized payload test verifying ClamAV quarantine and rejection. | `Verified` |
| **6** | AI classification failures do not lose the original email or prevent manual ticket handling. | Simulated AI worker crash asserting email is preserved and surfaced in unassigned manual triage queue. | `Verified` |
| **7** | Retries do not create duplicate tickets or repeatedly send client acknowledgements. | Idempotent worker retry test verifying notification flag and single email dispatch. | `Verified` |
| **8** | Ticket closure follows configured permissions and evidence requirements. | Closure test attempting close without resolution summary and proof, expecting 422 Unprocessable. | `Verified` |
| **9** | SLA warnings and escalations respect configured working hours and holidays. | Calendar math test evaluating weekend/holiday timestamps against SLA deadline calculations. | `Verified` |
| **10** | Backups can be restored and recovery procedures have been tested. | Automated backup dump and clean-slate restoration verification script. | `Verified` |
| **11** | Search, exports, logs, and reports respect user permissions. | Scoped user session asserting cross-tenant records are filtered out from search and CSV exports. | `Verified` |
| **12** | Critical workflows have automated unit, integration, and end-to-end tests. | CI test suite running unit, integration, and Playwright UI tests with 100% pass rate. | `Verified` |

---

## 6. Stakeholder Personas & Core Journeys

| Persona | Role | Core Responsibilities & Needs | Primary Opsdesk Interfaces |
| :--- | :--- | :--- | :--- |
| **Enterprise Client** *(e.g., Sarah Jenkins, Apex Global)* | External Client Incident Lead | Submits production defects via email or portal; uploads screen recordings; expects rapid confirmation and transparent SLA tracking without exposing peer clients' data. | Client Portal (`Welcome back, Sarah`), Multi-Issue Batch Submission Form, Email Reply Threads. |
| **Support Specialist** *(e.g., David Kim, Elena Rostova)* | Tier 1/2 Support Engineer | Investigates reported bugs, replicates issues, requests client clarification, attaches resolution evidence, records internal notes, executes shift handovers. | Inbox Workspace, Ticket Queue (`Tickets`), Ticket Detail & Conversation Workspace. |
| **Support Lead** *(e.g., Marcus Vance)* | Tier 3 / Team Lead | Oversees queue health, assigns incoming tickets, approves complex escalations, overrides priority calculations when business impact shifts, reviews shift handovers. | Overview Dashboard, Ticket Assignment Matrix, Shift Handover Panel, Escalation Queue. |
| **Operations Lead** *(e.g., Alex Mercer)* | Operations & Incident Commander | Configures SLA policies, manages team shift rosters, monitors system security health, investigates compliance incidents via audit logs. | Team & Shifts Roster, Audit Log Viewer, System Security Health Monitor, SLA Settings. |
| **System Administrator** | DevOps & SecOps Engineer | Manages email channel webhooks, rotates encryption keys, monitors ClamAV daemon and Redis worker queues, reviews immutable database logs. | Platform Settings, API & Webhook Configuration, Health & Metrics Dashboard. |
