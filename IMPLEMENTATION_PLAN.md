# Master Implementation Plan & Phased Roadmap (Enterprise Edition)

**Document Version:** 2.0.0 (Tri-Phased Prioritization & Risk Register)  
**Status:** Engineering Roadmap & Milestones Specification  
**Parent Document:** [PROJECT_OVERVIEW.md](file:///c:/Users/SEC/Desktop/project_management/PROJECT_OVERVIEW.md)  
**Execution Rule:** Planning & Approval Deliverable — Code implementation follows explicit user review  

---

## 1. Tri-Phased Implementation Strategy

To ensure rapid delivery of a secure, compliant baseline while managing operational complexity, system capabilities are strictly categorized into three priority tiers:

```mermaid
flowchart LR
    subgraph P0["P0: Launch Critical (First Secure Release)"]
        Ingest["Email Ingestion & Deduplication"]
        Scrub["Secret & PII Redaction"]
        Auth["Least-Privilege RBAC & Sessions"]
        Tickets["Core Ticket Lifecycle & Subaddressing"]
        Vault["Evidence Vault & ClamAV Quarantine"]
        Shifts["Shift Roster & Handover Protocol"]
        Audit["Immutable Audit Log"]
        UI["Quiet Craft Enterprise UI"]
        Tests["Automated Security & Unit Tests"]
    end

    subgraph P1["P1: Operational Improvements (Fast Follow)"]
        AIClass["AI Email Classification & Human Review"]
        MultiSplit["Multi-Complaint Splitting"]
        Entities["Smart Entity Extraction"]
        Drafts["AI Draft Response Suggestions"]
        SLA["SLA Business Hours Engine & Breach Alerts"]
        Search["Advanced Search & Saved Views"]
        Merge["Duplicate Ticket Merging"]
        DLQ["Dead-Letter Queue Admin Replay"]
    end

    subgraph P2["P2: Future Enhancements (Roadmap)"]
        GitSync["GitHub / GitLab Two-Way Sync"]
        SSO["Enterprise SAML 2.0 / SSO"]
        Webhooks["Slack / Teams Incident Webhooks"]
        Analytics["Recurring Failure Predictive Analytics"]
        RuleBuilder["Visual Routing Workflow Builder"]
    end

    P0 --> P1 --> P2
```

---

## 2. Priority Scope Breakdown

### 2.1 P0: Mandatory Launch Features (First Secure Release)
* **Email Ingestion & Deduplication:** Webhook receiver (`POST /api/v1/webhooks/email/inbound`) with RFC 2822 `Message-ID` hashing and subaddress thread tracking (`support+tk-...`).
* **Secret Redaction & Prompt Defense:** Pre-storage regex scrubbing of API keys, AWS credentials, and passwords; adversarial prompt injection detection and automatic priority locking.
* **Core Ticket Management:** ACID ticket state machine (`Open`, `Assigned`, `In Progress`, `Pending Client`, `Resolved`, `Closed`).
* **Shift Handover Protocol:** 24-hour visual coverage timeline, online/break statuses, and atomic multi-ticket handover with audit logs.
* **Evidence Vault & ClamAV:** Private S3 storage, 15-minute presigned URLs, and fail-closed ClamAV antivirus scanning (`PolicyRequired`).
* **Security & RBAC:** Argon2id authentication, secure session cookies, least-privilege role checking on all routes, and rate limiting.
* **Tamper-Resistant Audit Trail:** Range-partitioned PostgreSQL append-only event logging.
* **User Interface:** Opsdesk v2.4 "Quiet Craft" dashboard, 3-pane inbox, ticket queue, ticket modal, shift roster, audit view, and client portal.
* **Automated Testing:** Unit test suite, ClamAV EICAR malware test, secret redaction test, and idempotent retry test.

### 2.2 P1: Operational Improvements (Fast Follow)
* **Email Intelligence & Human Review:** Autonomous classification into Bug Reports, Feature Requests, Inquiries, Complaints, and Incidents, with UI verification modal.
* **Multi-Complaint Email Splitting:** Automatic detection of multiple issues in a single email, generating linked child tickets.
* **Smart Entity Extraction:** Automated parsing of error messages, stack traces, affected modules, and reproduction steps.
* **Draft Response Suggestions:** Staff review interface for suggested client replies (strict rule: no auto-sending sensitive replies).
* **SLA Business Hours Engine:** Response and resolution deadline math accounting for operating hours, timezones, and holiday calendars.
* **Proactive SLA Breach Alerts:** Visual 75% elapsed warning pills and lead notifications.
* **Advanced Search & Saved Views:** GIN trigram indexing, persistent saved filters, and role-scoped query isolation.
* **Duplicate Ticket Merging:** Lead tool to merge duplicate reports into a primary ticket while preserving complete history.
* **Dead-Letter Queue Management:** Admin console for inspecting failed background jobs and executing safe replays.

### 2.3 P2: Future Enhancements (Post-Launch Roadmap)
* **Developer Sync:** Bi-directional integration linking Opsdesk tickets to GitHub Issues or GitLab merge requests.
* **Identity Provider Integration:** SAML 2.0 / Microsoft Entra ID / Okta enterprise single sign-on.
* **ChatOps Webhooks:** Real-time alert dispatch to Slack and Microsoft Teams channels.
* **Predictive Defect Analytics:** Trend analysis identifying chronic component regressions across enterprise clients.
* **Visual Workflow Builder:** Drag-and-drop rule engine for custom categorization and team escalation trees.

---

## 3. Technical Risk Register & Mitigations

| Risk ID | Risk Description | Severity | Likelihood | Mitigation Strategy |
| :---: | :--- | :---: | :---: | :--- |
| **R-01** | **ClamAV Daemon Unreachable / Latency Spike:** ClamAV socket timeout blocks email ingestion or evidence upload. | High | Medium | **Fail-Closed Async Architecture:** Files are immediately placed in quarantine (`PolicyRequired`). Scan jobs run asynchronously in Redis/Celery without blocking HTTP ingestion. |
| **R-02** | **Duplicate Email Loop Storm:** Multi-recipient forward loops spam webhook receiver, exhausting worker queue. | High | Low | **Atomic Idempotency Lock:** SHA-256 hash of `Message-ID` checked in Redis via distributed lock and enforced via database unique constraint before worker enqueue. |
| **R-03** | **AI Hallucination / Misclassification:** Local NLP engine misclassifies a critical production outage as a low-priority inquiry. | Critical | Medium | **Human-in-the-Loop & Rule Fallback:** Deterministic keywords (e.g. "outage", "production down", "data loss") override AI to P1 Critical; all AI classifications require human verification. |
| **R-04** | **Adversarial Prompt Injection:** Malicious client email attempts to hijack automated triaging to grant privileges or leak data. | High | Medium | **Multi-Layer Content Armor:** Structural prompt regex detection strips instruction overrides, locks priority to Medium, and halts automated processing. |
| **R-05** | **Cross-Tenant Information Disclosure (IDOR):** Client manipulates ticket ID or presigned URL to view competitor's confidential bug report. | Critical | Low | **PostgreSQL Row-Level Security (RLS):** Database enforces `client_id` isolation at the query level; S3 presigned URLs expire in 15 minutes and require backend role verification. |
| **R-06** | **Unaccepted Shift Handover Dropout:** Specialist goes offline during shift change without recipient acknowledging transferred tickets. | High | Low | **Automated Escalation Timeout:** Handover tickets enter `pending_acknowledgement`. If unaccepted after 20 minutes, automated escalation alerts the Incident Commander. |

---

## 4. Production-Readiness Acceptance Verification Plan (12 Checklist Items)

```mermaid
gantt
    title Production Readiness Acceptance Verification Schedule
    dateFormat YYYY-MM-DD
    section P0 Core Tests
    1. Idempotency & Deduplication Test       :active, t1, 2026-10-15, 1d
    3. Cross-Tenant IDOR & RLS Penetration    :active, t3, 2026-10-15, 1d
    4. Shift Handover & Audit Traceability    :active, t4, 2026-10-16, 1d
    5. ClamAV Quarantine & EICAR Rejection    :active, t5, 2026-10-16, 1d
    7. Worker Retry & Notification Safeguard  :active, t7, 2026-10-17, 1d
    8. Ticket Closure Evidence Validation     :active, t8, 2026-10-17, 1d
    10. Backup Restoration Drill              :active, t10, 2026-10-18, 1d
    12. Automated CI/CD Regression Suite      :active, t12, 2026-10-18, 1d
    section P1 Tests
    2. Multi-Complaint Email Splitting Test   :t2, 2026-10-19, 1d
    6. AI Worker Crash & Manual Fallback      :t6, 2026-10-19, 1d
    9. SLA Business Hours & Holiday Math      :t9, 2026-10-20, 1d
    11. Scoped Search & CSV Export Security   :t11, 2026-10-20, 1d
```

### Verification Protocols
1. **Idempotency (Item 1):** Replay 50 concurrent requests with identical `Message-ID`. Verify exactly 1 ticket created, 49 duplicate responses, 0 duplicate notifications.
2. **Multi-Complaint (Item 2):** Ingest synthetic email reporting "Issue A: Webhook 500" and "Issue B: CSS broken". Verify creation of parent ticket with 2 linked child tickets.
3. **IDOR & RLS (Item 3):** Authenticate as Client A (Sarah Jenkins) and attempt direct fetch of Client B's ticket ID (`GET /api/v1/tickets/{client_b_id}`). Expect 404/403.
4. **Handover History (Item 4):** Reassign 5 tickets from Marcus to Elena. Assert `ticket_assignments` status `pending_acknowledgement` and `audit_events` row generated.
5. **Malware Quarantine (Item 5):** Upload standard EICAR test string. Verify ClamAV scans stream, flags `infected`, marks attachment `rejected`, and disallows presigned download issuance.
6. **AI Resilience (Item 6):** Terminate local NLP worker and ingest email. Assert ticket is safely created in unassigned queue with `human_reviewed=false`.
7. **Retry Safeguard (Item 7):** Simulate worker failure during email ingestion. Assert retry does not duplicate client notification emails.
8. **Closure Evidence (Item 8):** Attempt to close P1 Critical ticket without resolution summary or proof attachment. Assert 422 Unprocessable Entity.
9. **SLA Business Hours (Item 9):** Ingest ticket on Friday at 4:55 PM with 1-hour SLA. Assert `resolution_due_at` resolves to Monday 8:55 AM, skipping weekend.
10. **Backup Recovery (Item 10):** Run database backup script, purge local container database, and restore from snapshot. Assert 100% record integrity.
11. **Scoped Search & Export (Item 11):** Query search API as Client A with search term matching Client B's tickets. Verify 0 cross-tenant leaks in results and CSV export.
12. **Automated CI/CD (Item 12):** Execute `pytest backend/tests` and Playwright frontend tests with 100% pass rate.
