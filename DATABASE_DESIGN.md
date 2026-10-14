# Database Design & Relational Schema Specification (13 Logical Entities)

**Document Version:** 2.0.0 (Enterprise Relational Specification)  
**Status:** Database Engineering Specification  
**Target Engine:** PostgreSQL 16+ with `pgcrypto` & `pgvector`  
**Parent Document:** [PROJECT_OVERVIEW.md](file:///c:/Users/SEC/Desktop/project_management/PROJECT_OVERVIEW.md)  
**Confidentiality Level:** Highly Confidential / Enterprise Internal  

---

## 1. Architectural Database Evaluation & Schema Lineage

In accordance with enterprise operational requirements and thorough code analysis of reference repositories (`open-helpdesk`, `laravel-service-desk`, `laravel-help-desk`, and `go-help-desk`), the **Opsdesk v2.4** database schema is organized into **13 core logical entities**.

### Entity Mapping & Source Repository Synthesis

| Logical Entity | Relational Tables | Key Capabilities & Schema Patterns Evaluated | Proven Design Heritage |
| :--- | :--- | :--- | :--- |
| **1. Clients & Contacts** | `clients`, `client_contacts` | Multi-tenant isolation, authorized email reporters, SLA tier binding, row-level security. | Modeled from `open-helpdesk/packages/db/src/schema/desk.ts` |
| **2. Mailboxes & Email Messages** | `mailboxes`, `email_messages` | Multi-account ingestion, raw MIME storage keys, RFC 2822 `Message-ID` hashing, SPF/DKIM verification signals. | Synthesized from `open-helpdesk` IMAP ingest & `laravel-help-desk` |
| **3. Tickets & Ticket Links** | `tickets`, `ticket_links` | Issue core, subaddress token (`tk-...`), parent-child subtasks, duplicate merging (`merged_into_ticket_id`). | Adapted from `muzimu217` subaddressing & `open-helpdesk` hierarchy |
| **4. Ticket Assignments** | `ticket_assignments`, `assignment_history` | Reassignment history, backup assignee routing, mandatory handover acknowledgment protocol, escalation timeouts. | Custom clean-room Opsdesk enterprise design |
| **5. Ticket Comments** | `ticket_comments`, `canned_responses` | Strict separation of internal engineering notes (never exposed) vs. public client replies, draft response state. | Synthesized from `open-helpdesk` and `laravel-help-desk` |
| **6. Attachments & Evidence** | `attachments`, `evidence_records` | Multi-format metadata, magic-byte sniffing results, ClamAV `PolicyRequired` state machine, isolated multi-complaint indexes. | Ported from `go-help-desk/backend/internal/antivirus` fail-closed pattern |
| **7. Ticket Status History** | `ticket_status_history` | Formal state machine transition records, timestamps, actor UUIDs, permitted transition enforcement. | Standard ACID compliance pattern |
| **8. SLA Policies** | `sla_policies`, `sla_targets`, `business_hours` | Multi-tier response & resolution targets, working hour schedules, holiday exceptions, breach warning flags. | Ported from `laravel-service-desk/src/Services/BusinessHoursService.php` |
| **9. Notifications** | `notifications`, `notification_logs` | Channel dispatch tracking (email/in-app/webhook), delivery idempotency tokens, retry counters. | Durable notification pattern |
| **10. Background Jobs** | `background_jobs`, `job_dead_letter` | Durable job queue tracking, payload hashing, exponential backoff, dead-letter archiving. | Modeled from BullMQ / Celery durable task architectures |
| **11. Audit Events** | `audit_events` (Partitioned) | Immutable append-only operational and security event stream, user IP, user agent, state diffs. | Range-partitioned PostgreSQL architecture |
| **12. Teams & Availability** | `teams`, `team_members`, `user_availability` | 24-hour coverage tracking, shift rosters, leave schedules, online/break/offline presence. | Aligned with Opsdesk v2.4 Team & Shifts UI |
| **13. Saved Views & Rules** | `saved_views`, `routing_rules` | User-defined queue filters, smart assignment rules, automated keyword classification triggers. | Modeled from `laravel-service-desk` rule engine |

---

## 2. Complete Relational Entity-Relationship (ER) Architecture

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ USERS : employs
    ORGANIZATIONS ||--o{ TEAMS : organizes
    ORGANIZATIONS ||--o{ CLIENTS : services
    ORGANIZATIONS ||--o{ MAILBOXES : monitors
    
    CLIENTS ||--o{ CLIENT_CONTACTS : registers
    CLIENTS ||--o{ TICKETS : owns
    
    MAILBOXES ||--o{ EMAIL_MESSAGES : receives
    EMAIL_MESSAGES ||--o| TICKETS : spawns
    
    USERS ||--o{ TICKET_ASSIGNMENTS : handles
    USERS ||--o{ TICKET_COMMENTS : writes
    USERS ||--o{ AUDIT_EVENTS : triggers
    
    TICKETS ||--o{ TICKET_LINKS : relates
    TICKETS ||--o{ TICKET_COMMENTS : contains
    TICKETS ||--o{ ATTACHMENTS : safeguards
    TICKETS ||--o{ TICKET_STATUS_HISTORY : tracks
    TICKETS ||--o{ NOTIFICATIONS : triggers
    
    SLA_POLICIES ||--o{ SLA_TARGETS : configures
    SLA_POLICIES ||--o{ TICKETS : enforces
    
    TEAMS ||--o{ TEAM_MEMBERS : includes
    USERS ||--o{ USER_AVAILABILITY : schedules
    
    BACKGROUND_JOBS ||--o{ JOB_DEAD_LETTER : quarantines
```

---

## 3. Production PostgreSQL DDL Schema

### 3.1 Organizations, Users & Availability (Entity 12)

```sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Organizations (Tenants)
CREATE TABLE organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    domain VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Teams (Support Tier 1, Technical Operations, Infrastructure, Security)
CREATE TABLE teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TYPE user_role AS ENUM (
    'admin', 'operations_lead', 'support_lead', 'support_specialist', 'auditor'
);
CREATE TYPE availability_status AS ENUM (
    'available', 'on_break', 'offline', 'on_leave'
);

-- Internal Support & Operations Engineers
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL, -- Argon2id
    role user_role NOT NULL DEFAULT 'support_specialist',
    availability availability_status NOT NULL DEFAULT 'offline',
    backup_assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
    mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_secret_encrypted VARCHAR(512),
    working_hours_start TIME NOT NULL DEFAULT '08:00:00',
    working_hours_end TIME NOT NULL DEFAULT '17:00:00',
    timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_active_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE team_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_lead BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_team_user UNIQUE (team_id, user_id)
);

CREATE TABLE user_availability_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    previous_status availability_status NOT NULL,
    new_status availability_status NOT NULL,
    reason TEXT,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### 3.2 Clients & Contacts (Entity 1)

```sql
CREATE TABLE clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
    company_name VARCHAR(255) NOT NULL,
    account_tier VARCHAR(50) NOT NULL DEFAULT 'standard', -- 'standard', 'enterprise_priority'
    primary_domain VARCHAR(255) NOT NULL,
    sla_policy_id UUID, -- FK to sla_policies
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE client_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(50),
    is_authorized_reporter BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### 3.3 Mailboxes & Email Messages (Entity 2)

```sql
CREATE TYPE email_auth_verdict AS ENUM ('pass', 'fail', 'softfail', 'neutral', 'none');

CREATE TABLE mailboxes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    address VARCHAR(255) NOT NULL UNIQUE, -- E.g. 'support@opsdesk.internal'
    display_name VARCHAR(150) NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    imap_host VARCHAR(255),
    imap_port INT DEFAULT 993,
    imap_username VARCHAR(255),
    imap_password_encrypted TEXT,
    webhook_secret_hash VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_synced_at TIMESTAMPTZ,
    sync_lag_seconds INT DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TYPE email_processing_status AS ENUM (
    'received', 'scrubbed', 'ticket_created', 'thread_appended', 'split_batch', 'duplicate_ignored', 'failed'
);

CREATE TABLE email_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    mailbox_id UUID NOT NULL REFERENCES mailboxes(id) ON DELETE RESTRICT,
    message_id VARCHAR(512) NOT NULL,
    message_id_hash VARCHAR(64) NOT NULL UNIQUE, -- SHA-256(message_id + from_email)
    thread_token VARCHAR(64), -- 'tk-{nanoid}'
    from_address VARCHAR(255) NOT NULL,
    from_name VARCHAR(150),
    to_address VARCHAR(255) NOT NULL,
    subject VARCHAR(512) NOT NULL,
    in_reply_to VARCHAR(512),
    references_header TEXT,
    raw_s3_storage_key VARCHAR(512) NOT NULL,
    headers JSONB NOT NULL,
    spf_verdict email_auth_verdict DEFAULT 'none',
    dkim_verdict email_auth_verdict DEFAULT 'none',
    dmarc_verdict email_auth_verdict DEFAULT 'none',
    redacted_body_text TEXT NOT NULL,
    redaction_count INT NOT NULL DEFAULT 0,
    prompt_injection_flag BOOLEAN NOT NULL DEFAULT FALSE,
    status email_processing_status NOT NULL DEFAULT 'received',
    error_message TEXT,
    received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_at TIMESTAMPTZ
);

CREATE INDEX idx_email_messages_hash ON email_messages(message_id_hash);
CREATE INDEX idx_email_messages_thread_token ON email_messages(thread_token);
```

### 3.4 Tickets & Ticket Links (Entity 3)

```sql
CREATE TYPE ticket_priority AS ENUM ('p1_critical', 'high', 'medium', 'low');
CREATE TYPE ticket_status AS ENUM (
    'open', 'assigned', 'in_progress', 'pending_client', 'pending_dev', 'resolved', 'closed'
);
CREATE TYPE ticket_category AS ENUM (
    'bug_report', 'feature_request', 'general_query', 'complaint', 'urgent_incident'
);

CREATE TABLE tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
    ticket_number VARCHAR(32) NOT NULL UNIQUE, -- 'TCK-00142'
    ticket_token VARCHAR(32) NOT NULL UNIQUE,  -- 'tk-a7b9c1d2e3f4'
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
    contact_id UUID REFERENCES client_contacts(id) ON DELETE SET NULL,
    mailbox_id UUID REFERENCES mailboxes(id) ON DELETE SET NULL,
    subject VARCHAR(512) NOT NULL,
    description TEXT NOT NULL,
    category ticket_category NOT NULL DEFAULT 'bug_report',
    priority ticket_priority NOT NULL DEFAULT 'medium',
    status ticket_status NOT NULL DEFAULT 'open',
    assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
    origin_email_id UUID REFERENCES email_messages(id) ON DELETE SET NULL,
    merged_into_ticket_id UUID REFERENCES tickets(id) ON DELETE SET NULL,
    
    -- Extracted Intelligence
    extracted_error_message TEXT,
    affected_module VARCHAR(100),
    steps_to_reproduce TEXT,
    expected_behavior TEXT,
    actual_behavior TEXT,
    ai_confidence_score NUMERIC(3, 2),
    human_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
    
    -- SLA Deadlines & Realized Timestamps
    first_response_due_at TIMESTAMPTZ,
    first_responded_at TIMESTAMPTZ,
    resolution_due_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ,
    total_time_pending_client_seconds INT NOT NULL DEFAULT 0,
    resolution_summary TEXT,
    is_escalated BOOLEAN NOT NULL DEFAULT FALSE,
    
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TYPE link_type AS ENUM (
    'parent_child', 'relates_to', 'blocks', 'is_blocked_by', 'duplicate_of', 'caused_by'
);

CREATE TABLE ticket_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    target_ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    relationship link_type NOT NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_ticket_link UNIQUE (source_ticket_id, target_ticket_id, relationship)
);

CREATE INDEX idx_tickets_search ON tickets USING gin(to_tsvector('english', subject || ' ' || description));
CREATE INDEX idx_tickets_status ON tickets(status);
CREATE INDEX idx_tickets_priority ON tickets(priority);
CREATE INDEX idx_tickets_assignee ON tickets(assignee_id);
CREATE INDEX idx_tickets_sla ON tickets(resolution_due_at) WHERE status NOT IN ('resolved', 'closed');
```

### 3.5 Ticket Assignments & Handover History (Entity 4)

```sql
CREATE TYPE assignment_status AS ENUM (
    'pending_acknowledgement', 'acknowledged', 'escalated', 'transferred'
);

CREATE TABLE ticket_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    assigned_from_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_to_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status assignment_status NOT NULL DEFAULT 'pending_acknowledgement',
    handover_notes TEXT,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    acknowledged_at TIMESTAMPTZ,
    escalation_due_at TIMESTAMPTZ NOT NULL, -- e.g. assigned_at + 20 minutes
    is_escalated BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_ticket_assignments_ticket ON ticket_assignments(ticket_id);
CREATE INDEX idx_ticket_assignments_user ON ticket_assignments(assigned_to_user_id);
```

### 3.6 Ticket Comments & Internal Notes (Entity 5)

```sql
CREATE TABLE ticket_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    author_contact_id UUID REFERENCES client_contacts(id) ON DELETE SET NULL,
    is_internal BOOLEAN NOT NULL DEFAULT FALSE, -- Internal Note (Yellow) vs Public Reply
    is_draft BOOLEAN NOT NULL DEFAULT FALSE,    -- AI or human draft awaiting authorization
    is_missing_evidence_request BOOLEAN NOT NULL DEFAULT FALSE,
    body_markdown TEXT NOT NULL,
    sanitized_html TEXT NOT NULL,
    origin_email_id UUID REFERENCES email_messages(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE canned_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    category VARCHAR(100) NOT NULL, -- 'acknowledgement', 'request_evidence', 'update', 'resolution'
    content_template TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### 3.7 Attachments & Evidence Vault (Entity 6)

```sql
CREATE TYPE scan_verdict AS ENUM ('clean', 'infected', 'unavailable');
CREATE TYPE attachment_status AS ENUM ('quarantined', 'verified', 'rejected');

CREATE TABLE attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    comment_id UUID REFERENCES ticket_comments(id) ON DELETE CASCADE,
    complaint_batch_index INT NOT NULL DEFAULT 1, -- Multi-complaint isolation index
    file_name VARCHAR(255) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    declared_mime_type VARCHAR(127) NOT NULL,
    detected_mime_type VARCHAR(127) NOT NULL, -- Python-magic sniffed byte type
    sha256_hash VARCHAR(64) NOT NULL,
    storage_key VARCHAR(512) NOT NULL UNIQUE,
    is_resolution_proof BOOLEAN NOT NULL DEFAULT FALSE,
    scan_status attachment_status NOT NULL DEFAULT 'quarantined',
    scan_verdict scan_verdict NOT NULL DEFAULT 'unavailable',
    scan_details TEXT,
    scanned_at TIMESTAMPTZ,
    uploaded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    uploaded_by_contact_id UUID REFERENCES client_contacts(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE attachment_access_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attachment_id UUID NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    contact_id UUID REFERENCES client_contacts(id) ON DELETE SET NULL,
    action VARCHAR(50) NOT NULL, -- 'presigned_url_issued', 'previewed', 'downloaded'
    ip_address INET,
    user_agent TEXT,
    accessed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### 3.8 Ticket Status History (Entity 7)

```sql
CREATE TABLE ticket_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    from_status ticket_status NOT NULL,
    to_status ticket_status NOT NULL,
    changed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    transition_reason TEXT,
    time_in_previous_status_seconds INT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_status_history_ticket ON ticket_status_history(ticket_id, created_at);
```

### 3.9 SLA Policies & Business Calendars (Entity 8)

```sql
CREATE TABLE sla_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    use_business_hours BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sla_targets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sla_policy_id UUID NOT NULL REFERENCES sla_policies(id) ON DELETE CASCADE,
    priority ticket_priority NOT NULL,
    first_response_target_minutes INT NOT NULL,
    resolution_target_minutes INT NOT NULL,
    warning_threshold_percentage INT NOT NULL DEFAULT 75,
    CONSTRAINT unique_policy_priority UNIQUE (sla_policy_id, priority)
);

CREATE TABLE business_hours_calendars (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6), -- 0=Sunday
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    timezone VARCHAR(64) NOT NULL DEFAULT 'UTC'
);

CREATE TABLE organization_holidays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    holiday_date DATE NOT NULL,
    CONSTRAINT unique_org_holiday UNIQUE (org_id, holiday_date)
);
```

### 3.10 Notifications & Delivery Logs (Entity 9)

```sql
CREATE TYPE notification_channel AS ENUM ('email', 'in_app', 'webhook_slack', 'webhook_teams');
CREATE TYPE notification_status AS ENUM ('queued', 'dispatched', 'delivered', 'failed');

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID REFERENCES tickets(id) ON DELETE CASCADE,
    recipient_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    recipient_email VARCHAR(255),
    channel notification_channel NOT NULL,
    title VARCHAR(255) NOT NULL,
    body_text TEXT NOT NULL,
    deduplication_token VARCHAR(64) NOT NULL UNIQUE,
    status notification_status NOT NULL DEFAULT 'queued',
    retry_count INT NOT NULL DEFAULT 0,
    dispatched_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### 3.11 Background Jobs & Dead-Letter Queue (Entity 10)

```sql
CREATE TYPE job_status AS ENUM ('queued', 'processing', 'completed', 'failed', 'dead_letter');

CREATE TABLE background_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_type VARCHAR(100) NOT NULL, -- 'email_ingest', 'clamav_scan', 'sla_evaluate', 'ai_triage'
    payload_hash VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL,
    status job_status NOT NULL DEFAULT 'queued',
    retry_count INT NOT NULL DEFAULT 0,
    max_retries INT NOT NULL DEFAULT 3,
    error_trace TEXT,
    locked_by_worker VARCHAR(100),
    locked_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE job_dead_letter (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES background_jobs(id) ON DELETE CASCADE,
    failure_reason TEXT NOT NULL,
    final_payload JSONB NOT NULL,
    archived_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_by_admin UUID REFERENCES users(id) ON DELETE SET NULL,
    replayed_at TIMESTAMPTZ
);
```

### 3.12 Audit Events Stream (Partitioned) (Entity 11)

```sql
CREATE TABLE audit_events (
    id UUID DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    actor_user_id UUID,
    actor_contact_id UUID,
    action VARCHAR(100) NOT NULL, -- 'TICKET_CREATED', 'SHIFT_HANDOVER', 'PRIORITY_OVERRIDDEN', 'EVIDENCE_ACCESSED'
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID NOT NULL,
    old_state JSONB,
    new_state JSONB,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE TABLE audit_events_2026_m10 PARTITION OF audit_events
    FOR VALUES FROM ('2026-10-01 00:00:00+00') TO ('2026-11-01 00:00:00+00');
CREATE TABLE audit_events_2026_m11 PARTITION OF audit_events
    FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');
```

### 3.13 Saved Views & Routing Rules (Entity 13)

```sql
CREATE TABLE saved_views (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    filter_criteria JSONB NOT NULL,
    sort_column VARCHAR(50) NOT NULL DEFAULT 'created_at',
    sort_direction VARCHAR(4) NOT NULL DEFAULT 'DESC',
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE routing_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    priority_order INT NOT NULL DEFAULT 100,
    match_conditions JSONB NOT NULL, -- e.g. {"client_tier": "enterprise_priority", "category": "bug_report"}
    target_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
    target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    target_priority ticket_priority,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

---

## 4. PostgreSQL Row-Level Security (RLS) Policies

To protect against cross-tenant unauthorized data access (OWASP A01: Broken Access Control), PostgreSQL Row-Level Security is enabled across all critical tables:

```sql
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE attachments ENABLE ROW LEVEL SECURITY;

-- Internal Agents Policy
CREATE POLICY agent_ticket_isolation ON tickets
    FOR ALL
    TO authenticated_agent
    USING (org_id = current_setting('app.current_org_id')::uuid);

-- Client Portal Isolation Policy
CREATE POLICY client_portal_ticket_isolation ON tickets
    FOR SELECT
    TO authenticated_client
    USING (client_id = current_setting('app.current_client_id')::uuid);

-- Attachment Access Policy
CREATE POLICY attachment_security_isolation ON attachments
    FOR SELECT
    TO authenticated_user
    USING (
        ticket_id IN (
            SELECT id FROM tickets WHERE org_id = current_setting('app.current_org_id')::uuid
        )
    );
```
