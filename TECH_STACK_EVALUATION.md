# Technology Stack Evaluation & Architectural Selection

**Document Version:** 1.0.0  
**Status:** Architecture Decision Record (ADR)  
**Parent Document:** [PROJECT_OVERVIEW.md](file:///c:/Users/SEC/Desktop/project_management/PROJECT_OVERVIEW.md)  
**Confidentiality Level:** Highly Confidential / Enterprise Internal  

---

## 1. Executive Summary & Selection Matrix

To meet the rigorous requirements of **Opsdesk**—where **Confidentiality & Security** are Priority #1, followed by **Correctness & Reliability**, **Simplicity & Usability**, and **Performance & Scalability**—we conducted an evidence-based evaluation of candidate stacks.

### Final Selected Technology Stack

| Layer | Selected Technology | Justification Highlights |
| :--- | :--- | :--- |
| **Frontend Framework** | **Next.js 15+ (App Router) with React 19 & TypeScript** | Server Components for instant initial paint; strict TypeScript contracts; effortless routing and streaming; aligns perfectly with the Opsdesk v2.4 UI reference. |
| **Styling & UI Tokens** | **Tailwind CSS v4 + Radix UI Primitives + Lucide Icons** | Implementation of the "Quiet Craft" token system (warm neutrals, high contrast borders, dark navy sidebar, minimal animations) with accessible headless primitives. |
| **Backend Core** | **Python 3.12+ with FastAPI (Async Modular Monolith)** | **Winner of backend evaluation.** Unmatched native capability for **confidential on-premise AI/ML classification** (eliminating third-party data leakage), strict Pydantic v2 input validation, native asynchronous I/O, and first-class integration with binary security pipelines (ClamAV, FFmpeg). |
| **Database & ORM** | **PostgreSQL 16+ with SQLAlchemy 2.0 (Async) + Alembic** | ACID transactional guarantees, Row-Level Security (RLS), JSONB indexing for raw email headers, `pgvector` extension ready for local semantic clustering without external vectors. |
| **Background Processing** | **Redis 7+ with Celery (or ARQ) + Beat Scheduler** | Robust distributed task queue, exponential backoff retries, dedicated dead-letter queues (DLQ), and periodic SLA monitoring sweeps. |
| **Encrypted Storage** | **S3-Compatible Private Storage (MinIO / AWS S3 SSE-KMS)** | Zero public bucket access; short-lived (15-minute) presigned GET/PUT URLs; client payload isolation. |
| **Email Ingestion Engine** | **Hybrid: Postmark/SendGrid Webhooks + TLS 1.3 IMAP Fallback** | Subaddressing (`support+tk-...`), Message-ID deduplication, DKIM/SPF verification, safe MIME parsing via Python `email` / `mail-parser`. |
| **Security Scanning** | **ClamAV Daemon (`clamd`) + Custom Regex Redactor** | Streaming socket virus inspection with fail-closed policy (`PolicyRequired`), automated PII/credential sanitization before DB persistence. |
| **DevOps & Containers** | **Docker & Multi-Stage Docker Compose** | Reproducible local and staging environments, isolated network boundaries, non-root user containers. |

---

## 2. In-Depth Backend Evaluation & Comparison

We evaluated the three candidate backends across seven technical criteria mandated by enterprise security and operational standards.

### Comparative Scoring Matrix (1 to 5 scale, 5 being best)

| Evaluation Criterion | Weight | Python + FastAPI | Node.js + NestJS | Laravel + PHP |
| :--- | :---: | :---: | :---: | :---: |
| **1. Email Parsing & Ingestion** | 15% | **4.8** (Mature MIME parsing, stream safety) | **4.4** (Good npm parsers, streaming buffers) | **4.6** (Excellent built-in mailers, synchronous FPM) |
| **2. Asynchronous Job Processing** | 15% | **4.7** (Celery / ARQ, distributed task workers) | **4.6** (BullMQ + Redis, lightweight) | **4.8** (Laravel Queues & Horizon are top-tier) |
| **3. AI Issue Classification & Prompt Defense** | 20% | **5.0** (Native HuggingFace, on-prem LLMs, prompt regex, tokenizers) | **3.2** (Heavily dependent on cloud APIs; risk of data leak) | **2.5** (Weak local ML ecosystem; cloud-wrapper dependent) |
| **4. Security & Zero-Trust Confidentiality** | 20% | **4.9** (Pydantic v2 validation, memory isolation, ClamAV socket streaming) | **4.2** (Class-validator, npm dependency attack surface) | **4.5** (Built-in CSRF/Auth, but legacy PHP attack vectors) |
| **5. Performance & Concurrency** | 10% | **4.7** (uvloop, async event loop, high throughput) | **4.6** (Node.js event loop, fast I/O) | **3.6** (PHP-FPM per-request boot unless Octane/Swoole) |
| **6. Testing & Static Analysis** | 10% | **4.8** (Pytest, Mypy/Pyright, Hypothesis fuzzing) | **4.5** (Jest/Vitest, TypeScript strict mode) | **4.7** (PHPUnit, Pest, PHPStan Level 9) |
| **7. Maintainability & Architecture** | 10% | **4.6** (Clean modular structure, explicit dependencies) | **4.1** (Heavy NestJS DI boilerplate, decorators) | **4.5** (Opinionated conventions, active ecosystem) |
| **Weighted Total Score** | **100%** | **4.80 / 5.0** | **4.19 / 5.0** | **4.16 / 5.0** |

---

### Detailed Analysis of Candidate Backends

#### Option A: Python with FastAPI (The Winning Architecture)
* **Email & Stream Processing:** Python’s standard library `email` module, augmented by `mail-parser` and `aiosmtpd`, delivers rock-solid RFC 2822 conformance. It handles corrupted headers, character set anomalies (ISO-2022-JP, Windows-1252), and multipart nested attachments without unexpected crashes.
* **Confidential AI Classification & Prompt Injection Defense:** **This is the decisive differentiator.** In a strict confidentiality environment, client emails cannot be indiscriminately transmitted to public third-party LLM endpoints (e.g., public OpenAI APIs). FastAPI allows local execution of distilled classification models (e.g., DeBERTa, Mistral/Llama via `llama-cpp-python`, or local `sentence-transformers`) entirely within the internal VPC. Furthermore, prompt injection filtering (as proven in `aikanii/helpdesk-agent/app/safety.py`) requires sophisticated regex and AST parsing that Python executes natively with zero overhead.
* **Binary File & Malware Pipeline:** FastAPI connects directly via asynchronous TCP sockets to the `clamd` daemon for streaming virus scanning. Attachment media validation (extracting frame rates, durations, and stripping EXIF metadata from screen recordings) uses native bindings like `ffmpeg-python` and `Pillow`.
* **Schema Validation & Security:** Pydantic v2 compiles its core validation engine in Rust, ensuring that every incoming request and webhook payload is validated against strict types in microseconds, preventing injection attacks before hitting the controller layer.

#### Option B: Node.js with NestJS
* **Strengths:** Sharing TypeScript between the Next.js frontend and NestJS backend enables shared DTOs and type contracts. BullMQ with Redis is an exceptionally fast, well-instrumented queue system.
* **Weaknesses:** NestJS introduces substantial architectural bloat (heavy dependency injection decorators, micro-modules). More critically, Node.js lacks a mature on-premise ML ecosystem; implementing local embeddings, vector similarity, and semantic bug categorization requires calling external Python microservices or public cloud APIs, violating our modular monolith preference and increasing third-party data leakage risks. Additionally, the Node.js ecosystem suffers from higher vulnerability risks in deep dependency trees (supply chain risks).

#### Option C: Laravel with PHP
* **Strengths:** Laravel provides a remarkably cohesive developer experience with built-in Queues, Horizon, Notifications, and the Mailbox package. As seen in our repository analysis of `laravel-service-desk` and `laravel-help-desk`, business models for tickets and SLAs can be structured rapidly.
* **Weaknesses:** PHP’s shared-nothing process model (PHP-FPM) incurs significant latency penalties for high-frequency webhook bursts unless wrapped in FrankenPHP or Laravel Octane. Local AI capabilities in PHP are practically non-existent, forcing reliance on external third-party APIs. Furthermore, long-lived streaming connections (such as ClamAV streaming sockets or WebSocket live ticket notifications) require secondary worker services.

---

## 3. Frontend Architecture: Next.js with TypeScript & Tailwind CSS

### Framework Selection: Next.js 15+ App Router
* **Server Components (RSC):** The initial render of the Dashboard and Ticket List is executed server-side, transmitting zero unnecessary client JavaScript for static layout elements and rendering immediately in under 800ms.
* **Client Boundaries:** Interactive islands—such as the real-time SLA countdown timers, the three-part email viewer, and the Shift Handover modal—are isolated using `'use client'` directives.
* **Routing Strategy:**
  * `/overview` — Executive summary, urgent ticket alerts, workload distribution.
  * `/inbox` — Three-pane email triage workspace.
  * `/tickets` — Searchable, filterable ticket table with SLA countdowns.
  * `/tickets/[id]` — Deep ticket workspace with email history, comments, and evidence.
  * `/team` — Shift operations, active coverage window, and handover actions.
  * `/audit` — Immutable activity history with CSV export.
  * `/settings` — SLA rules, email webhooks, role management.

### Component & Styling System: Opsdesk "Quiet Craft"
* Directly reproduces the color tokens extracted from `stitch_secure_ticket_management_system/quiet_craft/DESIGN.md`:
  * Surface Neutral: `#f9f9f8` (warm porcelain)
  * Containers: `#ffffff` (card backgrounds) and `#eeeeed` (subtle dividers)
  * Dark Navy Sidebar: `#111827` (slate/navy contrast) with clean line navigation
  * Accent Brand Blue: `#0051d5` (primary interactive buttons and indicators)
  * Semantic Indicators: `#ba1a1a` (Critical / Urgent SLA risk), `#d97706` (High / Needs Review), `#16a34a` (Resolved / Active Online)
* Typography: Inter for clean corporate legibility; JetBrains Mono for ticket IDs (`#TCK-00142`) and SLA timers.
* Primitives: Radix UI Headless primitives for accessible dropdowns, dialogs, tooltips, and tab switching, guaranteeing full WCAG 2.1 AA keyboard compliance.

---

## 4. Database & Supporting Services Evaluation

### 1. Database: PostgreSQL 16+
* **Relational Rigor & Transactions:** Support tickets require strict ACID consistency. Reassigning a ticket, closing a shift, and appending an audit record must occur within a single atomic database transaction.
* **JSONB Capabilities:** Inbound emails carry unpredictable headers and raw provider metadata. PostgreSQL’s `JSONB` with GIN indexing allows full-text querying of email transport headers without requiring a separate document store.
* **Row-Level Security (RLS):** As demonstrated in `open-helpdesk` (`packages/db/src/apply-rls.ts`), PostgreSQL RLS provides defense-in-depth, preventing unauthorized agents from viewing tickets outside their assigned client organization or confidentiality boundary even if an application query contains an IDOR flaw.
* **Future-Proof Vector Support:** The `pgvector` extension allows embedding-based issue deduplication (finding similar prior tickets) directly within PostgreSQL without adding an external vector database.

### 2. Cache & Background Job Broker: Redis 7+
* **Role:**
  * Message broker for Celery background tasks (email parsing, ClamAV scanning, SLA cron sweeps).
  * Fast ephemeral cache for active user presence and shift statuses (`available`, `on_break`, `offline`).
  * Distributed lock manager (`Redlock`) to ensure that two concurrent webhooks for the same email message cannot spawn twin tickets.

### 3. Private Object Storage: S3-Compatible Storage
* **Role:** Stores raw MIME emails, extracted attachments, PDF invoices, and MP4/WebM screen recordings.
* **Security Controls:**
  * Bucket policies block 100% of public internet traffic.
  * Files are stored under hashed, non-guessable UUID keys (`/evidence/{ticket_id}/{sha256_hash}.bin`).
  * Access is granted exclusively via backend-generated presigned GET URLs with a strict 15-minute expiration time.
  * Server-Side Encryption with KMS (SSE-KMS) using customer-managed keys.

### 4. Email Ingestion Service: Hybrid Webhook + IMAP Architecture
* **Primary (Webhooks):** Postmark Inbound / SendGrid Inbound Parse. Delivers structured JSON with pre-parsed MIME data over HTTPS with cryptographic HMAC signature verification.
* **Secondary / On-Premise (IMAP over TLS 1.3):** For enterprise clients mandating self-hosted email accounts (e.g., corporate Microsoft 365 or Google Workspace), a scheduled background worker polls the mailbox using IMAP IDLE over TLS 1.3 with OAuth2 authentication.

---

## 5. Architectural Topology: The Modular Monolith

Rather than introducing distributed microservices—which incur significant network latency, distributed transaction complexity, and increased attack surfaces—**Opsdesk will be built as a Modular Monolith**.

```mermaid
graph TD
    subgraph Browser["Next.js 15+ Frontend (Port 3000)"]
        UI["Opsdesk Dashboard & UI Views"]
        RSC["React Server Components"]
        API_PROXY["Next.js Route Handlers / API Client"]
    end

    subgraph BackendMonolith["FastAPI Modular Monolith (Port 8000)"]
        API_ROUTER["API Router & Auth Middleware"]
        MOD_EMAIL["Email Ingestion Module"]
        MOD_TICKET["Ticket Core & Threading Module"]
        MOD_PRIORITY["Priority & AI Classifier Module"]
        MOD_TEAM["Team & Shift Handover Module"]
        MOD_EVIDENCE["Evidence & Storage Module"]
        MOD_SLA["SLA & Escalation Engine"]
        MOD_AUDIT["Immutable Audit Logger"]
    end

    subgraph SupportingServices["Infrastructure & Supporting Services"]
        PG[(PostgreSQL 16+ Database)]
        REDIS[(Redis 7+ Broker & Cache)]
        S3[(Encrypted Object Storage)]
        CLAMAV["ClamAV Daemon"]
        CELERY["Celery Ingestion & Cron Workers"]
    end

    UI --> API_PROXY
    API_PROXY --> API_ROUTER
    API_ROUTER --> MOD_EMAIL
    API_ROUTER --> MOD_TICKET
    API_ROUTER --> MOD_PRIORITY
    API_ROUTER --> MOD_TEAM
    API_ROUTER --> MOD_EVIDENCE
    API_ROUTER --> MOD_SLA
    API_ROUTER --> MOD_AUDIT

    MOD_EMAIL --> REDIS
    REDIS --> CELERY
    CELERY --> MOD_TICKET
    CELERY --> CLAMAV
    CELERY --> S3
    MOD_TICKET --> PG
    MOD_AUDIT --> PG
    MOD_SLA --> REDIS
```

### Modular Boundaries & Encapsulation
* Every domain module possesses its own schemas, domain models, services, and internal interfaces.
* Inter-module calls occur via defined Python service interfaces, never via direct raw SQL joins across unrelated module boundaries.
* This architecture preserves extreme simplicity during development and testing, while enabling seamless extraction of specific workers into independent containers if traffic dictates in the future.
