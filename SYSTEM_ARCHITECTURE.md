# System Architecture & Component Design (Enterprise Specification)

**Document Version:** 2.0.0 (Enterprise Resilient Architecture)  
**Status:** Architecture Specification  
**Parent Document:** [PROJECT_OVERVIEW.md](file:///c:/Users/SEC/Desktop/project_management/PROJECT_OVERVIEW.md)  
**Confidentiality Level:** Highly Confidential / Enterprise Internal  

---

## 1. Architectural Principles & Paradigm

**Opsdesk** is designed as a **Security-Hardened Modular Monolith with Asynchronous Worker Queues**. It combines rapid engineering iteration with strict domain boundaries, zero-trust data handling, and deterministic background pipelines.

### Core Architectural Axioms
1. **Zero Direct External Storage Access:** Clients, agents, and external mail systems never write directly to or read directly from object storage without prior backend authentication, permission evaluation, and cryptographic presigned token issuance.
2. **Strict Ingestion Idempotency:** Any incoming email, webhook dispatch, or retry attempt can be processed $N$ times without creating duplicate tickets or sending repetitive notifications.
3. **Decoupled Heavy Processing:** Webhook and HTTP ingestion endpoints complete in under 50ms by delegating MIME parsing, secret scrubbing, virus scanning, and priority classification to durable background worker queues (Redis + Celery).
4. **Human-in-the-Loop Intelligence:** AI classifications, extracted entities, and draft responses are treated as advisory recommendations. Sensitive client communications are never dispatched without explicit human engineer sign-off.
5. **Fail-Closed Security Posture:** If a security scanner (e.g. ClamAV) is unreachable or fails, the payload is quarantined under `PolicyRequired` rather than assumed clean.

---

## 2. High-Level System Architecture Diagram

```mermaid
flowchart TD
    subgraph InboundChannels["Inbound Client Channels"]
        EmailClient["Client Email (Outlook / Gmail / Apple)"]
        ClientPortal["Opsdesk Client Portal (Sarah Jenkins)"]
        MailGateway["Mail Gateways (Postmark / Brevo / TLS IMAP)"]
    end

    subgraph EdgeLayer["Edge & Ingress Security Layer"]
        ReverseProxy["Edge Reverse Proxy (Nginx / Cloudflare)<br/>TLS 1.3 Termination, Rate Limiting (120 req/min)"]
    end

    subgraph CoreBackend["FastAPI Core Modular Monolith"]
        AuthMiddleware["RBAC & Session Middleware (Argon2id / JWT)"]
        IngestRouter["Webhook & Ingestion Router"]
        TicketRouter["Ticket Management & SLA Router"]
        ShiftRouter["Shift Roster & Handover Router"]
        EvidenceRouter["Evidence Vault & Presigned Token Router"]
        AuditService["Append-Only Audit Logging Service"]
    end

    subgraph DurableQueue["Durable Asynchronous Processing (Redis + Celery)"]
        Broker["Redis 7+ Queue Broker"]
        IngestWorker["Email MIME Parser & Deduplication Worker"]
        ClamWorker["ClamAV Streaming Scanner Worker"]
        NlpWorker["Email Intelligence & Entity Extraction Worker"]
        SlaWorker["SLA Monitor & Escalation Worker (Celery Beat)"]
        DeadLetter["Dead-Letter Queue (DLQ) & Admin Replay"]
    end

    subgraph StorageLayer["Data & Evidence Infrastructure"]
        Postgres[(PostgreSQL 16+ Primary with RLS)]
        PrivateS3[(Private Encrypted S3 Bucket - AES-256-GCM)]
        ClamAV["ClamAV Antivirus Daemon (TCP 3310)"]
    end

    EmailClient -->|SMTP| MailGateway
    MailGateway -->|HMAC Webhook| ReverseProxy
    ClientPortal -->|HTTPS / REST| ReverseProxy
    ReverseProxy --> AuthMiddleware

    AuthMiddleware --> IngestRouter
    AuthMiddleware --> TicketRouter
    AuthMiddleware --> ShiftRouter
    AuthMiddleware --> EvidenceRouter

    IngestRouter -->|Enqueue Task| Broker
    IngestRouter -->|Check SHA-256 Hash| Postgres
    TicketRouter --> Postgres
    ShiftRouter --> Postgres
    EvidenceRouter --> PrivateS3
    AuditService --> Postgres

    Broker --> IngestWorker
    Broker --> ClamWorker
    Broker --> NlpWorker
    Broker --> SlaWorker
    Broker -.->|Max Retries Exceeded| DeadLetter

    IngestWorker --> Postgres
    IngestWorker --> PrivateS3
    ClamWorker --> ClamAV
    ClamWorker --> Postgres
    NlpWorker --> Postgres
    SlaWorker --> Postgres
```

---

## 3. Detailed Data Flows & Pipelines

### Pipeline 1: Asynchronous Email Ingestion, Deduplication & DLQ Retries

```mermaid
sequenceDiagram
    autonumber
    actor Client as Enterprise Client
    participant Gateway as Inbound Mail Gateway
    participant Ingest as FastAPI Webhook Router
    participant Redis as Durable Redis Queue
    participant Worker as Background Ingest Worker
    participant DB as PostgreSQL 16
    participant DLQ as Dead-Letter Queue

    Client->>Gateway: Sends email with logs/video
    Gateway->>Ingest: POST /api/v1/webhooks/email/inbound (HMAC signed)
    Ingest->>Ingest: Verify HMAC signature & compute Message-ID SHA-256
    alt Duplicate Message-ID Hash Exists
        Ingest-->>Gateway: 200 OK (Idempotent: "duplicate_ignored")
    else Fresh Message
        Ingest->>DB: Insert email_messages (status='received')
        Ingest->>Redis: Enqueue job 'process_inbound_email'
        Ingest-->>Gateway: 202 Accepted (queued_in_50ms)
    end

    Redis->>Worker: Consume 'process_inbound_email'
    critical Worker Execution with Exponential Backoff
        Worker->>Worker: Parse MIME body, sniff attachment magic bytes
        Worker->>DB: Check thread_token (support+tk-{token}@...)
        alt Existing Thread
            Worker->>DB: Append to ticket_comments (is_internal=false)
        else Fresh Complaint
            Worker->>Worker: Check for multiple complaints in body
            alt Multi-Complaint Detected
                Worker->>DB: Create parent ticket + discrete linked child tickets
            else Single Issue
                Worker->>DB: Create single ticket (#TCK-xxxxx)
            end
        end
    option Worker Exception
        Worker->>Redis: Retry with backoff (5s, 30s, 300s)
    option Max Retries (3) Exceeded
        Worker->>DLQ: Move to job_dead_letter with error trace
        Worker->>DB: Flag email_messages (status='failed')
    end
```

---

### Pipeline 2: Email Intelligence, Entity Extraction & Human Review

```mermaid
flowchart TD
    RawBody["Sanitized Email Body"] --> SecretScrub["Secret & PII Scrubber (Regex)"]
    SecretScrub --> PromptGuard["Prompt Injection Defense Filter"]
    
    PromptGuard -->|Injection Flagged| LockPriority["Lock Priority to Medium<br/>Flag UI Alert Banner<br/>Route to Ops Lead"]
    PromptGuard -->|Clean Content| IntentClassifier["Intent Classification Engine"]
    
    IntentClassifier --> MultiCheck{"Multiple Independent<br/>Complaints?"}
    MultiCheck -->|Yes| SplitEngine["Split into Linked Child Tickets<br/>(Relationship: 'parent_child')"]
    MultiCheck -->|No| SingleTicket["Single Ticket Pipeline"]
    
    SplitEngine --> Extractor["Smart Information Extractor"]
    SingleTicket --> Extractor
    
    Extractor --> ExtractedEntities["Extract:<br/>• Error Messages & Traces<br/>• Affected Modules<br/>• Steps to Reproduce<br/>• Expected vs Actual"]
    
    ExtractedEntities --> DraftGen["Draft Response Generator"]
    DraftGen --> HumanReviewModal["Human Review Interface (Opsdesk UI)<br/>• Engineer verifies classification<br/>• Engineer edits draft reply<br/>• Engineer authorizes client dispatch"]
```

---

### Pipeline 3: Team Availability, Routing & Shift Handover Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor Outgoing as Outgoing Lead (Marcus Vance)
    participant UI as Opsdesk Team & Shifts UI
    participant API as FastAPI Shift Router
    participant Engine as Routing & Assignment Engine
    participant DB as PostgreSQL 16
    actor Incoming as Incoming Lead (Elena Rostova)

    Outgoing->>UI: Selects 5 active tickets & initiates handover
    Outgoing->>UI: Inputs structured handover notes & clicks "Execute Handover"
    UI->>API: POST /api/v1/shifts/handover
    API->>Engine: Validate incoming user is active and on-duty
    API->>DB: Begin ACID Transaction
    API->>DB: Create handover_events record
    API->>DB: Insert ticket_assignments (status='pending_acknowledgement')
    API->>DB: Insert audit_events (action='SHIFT_HANDOVER')
    API->>DB: Commit Transaction
    API-->>UI: 200 OK (Handover Dispatched)

    Incoming->>UI: Receives notification banner: "5 Tickets Awaiting Handover Sign-off"
    alt Acknowledged within 20 Minutes
        Incoming->>UI: Reviews tickets & clicks "Acknowledge Handover"
        UI->>API: POST /api/v1/shifts/handover/{id}/acknowledge
        API->>DB: Update ticket_assignments (status='acknowledged')
    else Unacknowledged Timeout (20 mins elapsed)
        API->>Engine: Celery Beat detects unaccepted assignment
        Engine->>DB: Escalate to Operations Commander (Alex Mercer)
        Engine->>DB: Insert audit_events (action='ASSIGNMENT_ESCALATED')
    end
```

---

### Pipeline 4: Fail-Closed Evidence Vault & Presigned URLs

```mermaid
sequenceDiagram
    autonumber
    actor Client as Client / Specialist
    participant API as FastAPI Evidence Router
    participant Magic as Magic-Byte Validator
    participant S3 as Encrypted Object Storage
    participant Worker as ClamAV Async Worker
    participant ClamD as ClamAV Daemon (TCP 3310)
    participant DB as PostgreSQL 16

    Client->>API: POST /api/v1/evidence/upload-intent (filename, size, declared_mime)
    API->>API: Enforce quota (<=50MB, <=10 files)
    API->>S3: Generate Presigned PUT URL (quarantined/ key)
    API-->>Client: Presigned PUT URL
    Client->>S3: Direct binary upload
    Client->>API: POST /api/v1/evidence/{id}/upload-complete
    
    API->>Worker: Enqueue ClamAV scan job
    Worker->>S3: Stream binary stream from S3
    Worker->>Magic: Sniff true MIME magic bytes
    alt Mismatched or Executable Byte Signature
        Worker->>DB: Update attachments (scan_status='rejected')
    else Valid Media/Log Type
        Worker->>ClamD: Stream chunks via zINSTREAM protocol
        alt ClamAV returns OK
            Worker->>S3: Move object to verified/ key
            Worker->>DB: Update attachments (scan_status='verified', scan_verdict='clean')
        else ClamAV returns FOUND VIRUS
            Worker->>S3: Purge file or move to isolated malware bucket
            Worker->>DB: Update attachments (scan_status='rejected', scan_verdict='infected')
        else ClamAV Daemon Unreachable
            Worker->>DB: Update attachments (scan_status='quarantined', scan_verdict='unavailable')
        end
    end
```

---

## 4. SLA Calculation Engine with Business Hours & Holidays

Modeled after the battle-tested operational algorithms in `jeffersongoncalves/laravel-service-desk/src/Services/BusinessHoursService.php`:

### Algorithm Logic
1. **Target Window Resolution:** Given a ticket created at $T_{start}$ with priority $P$, query `sla_targets` for target duration $D$ (e.g., Critical: 15 minutes First Response, 2 hours Resolution).
2. **Business Hours Evaluation:** If `use_business_hours = TRUE`, evaluate whether $T_{start}$ falls within active operating hours (from `business_hours_calendars`).
3. **Holiday & Weekend Skipping:** If $T$ falls on a configured organization holiday (`organization_holidays`) or weekend, pause clock advancement until the next active working window.
4. **Client-Pending Pausing:** When a ticket is placed into `pending_client`, record timestamp $T_{pause}$. Upon client response $T_{resume}$, append $(T_{resume} - T_{pause})$ to `total_time_pending_client_seconds` and extend `resolution_due_at` accordingly.
5. **Breach Warning Threshold:** When elapsed working time reaches 75% of $D$, dispatch a visual SLA warning pill to the UI and alert the assigned specialist.
