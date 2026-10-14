# Security, Confidentiality & Threat Model Specification (Enterprise Hardened)

**Document Version:** 2.0.0 (Mandatory Release Requirements)  
**Status:** Enterprise Security Architecture Specification  
**Parent Document:** [PROJECT_OVERVIEW.md](file:///c:/Users/SEC/Desktop/project_management/PROJECT_OVERVIEW.md)  
**Security Posture:** Zero-Trust / Defense-in-Depth / Fail-Closed  

---

## 1. Zero-Trust Security Philosophy & Release Standards

All security controls defined in this document are **mandatory release requirements**, not optional enhancements. 

Enterprise client communications handled by **Opsdesk** contain critical production tokens, infrastructure keys, unredacted database dumps, customer PII, and internal architectural disclosures. The system adheres to four foundational operational directives:
1. **Confidentiality Outranks Convenience:** Every sensitive resource is protected behind least-privilege backend authorization. No entity or evidence artifact can be accessed via unauthenticated public URLs or guessable identifiers.
2. **Fail-Closed Verification:** A security check that encounters an internal exception (e.g., an unreachable ClamAV scanner daemon) must quarantine the object under `PolicyRequired` rather than defaulting to an unverified allow.
3. **No Raw Client PII or Credentials to Public APIs:** Email sanitization, secret scrubbing, and entity extraction are conducted inside the private VPC using deterministic rules and local AI engines.
4. **Log Cleanliness & Zero-Leakage Hygiene:** Raw incoming email bodies, client passwords, session tokens, and presigned S3 URLs are strictly excluded from console logs, Datadog traces, and exception alerts.

---

## 2. Least-Privilege Role-Based Access Control (RBAC) Matrix

Every backend endpoint strictly validates caller identity, active session status, and role scope:

| API Endpoint Scope | Admin | Operations Lead | Support Lead | Support Specialist | Client Contact | Auditor |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `GET /api/v1/tickets` (Own Org) | `Read/Write` | `Read/Write` | `Read/Write` | `Read/Write` | `Read (Own Only)` | `Read Only` |
| `POST /api/v1/tickets/{id}/comments` (Public Reply) | `Allowed` | `Allowed` | `Allowed` | `Allowed` | `Allowed` | `Forbidden` |
| `POST /api/v1/tickets/{id}/comments` (Internal Note) | `Allowed` | `Allowed` | `Allowed` | `Allowed` | `Forbidden` | `Read Only` |
| `POST /api/v1/shifts/handover` | `Allowed` | `Allowed` | `Allowed` | `Allowed` | `Forbidden` | `Forbidden` |
| `POST /api/v1/evidence/upload-intent` | `Allowed` | `Allowed` | `Allowed` | `Allowed` | `Allowed` | `Forbidden` |
| `GET /api/v1/evidence/{id}/download-url` | `Allowed` | `Allowed` | `Allowed` | `Allowed` | `Allowed (Own Only)`| `Allowed` |
| `PATCH /api/v1/tickets/{id}/priority` (Override) | `Allowed` | `Allowed` | `Allowed` | `Forbidden` | `Forbidden` | `Forbidden` |
| `POST /api/v1/tickets/{id}/merge` | `Allowed` | `Allowed` | `Allowed` | `Forbidden` | `Forbidden` | `Forbidden` |
| `GET /api/v1/audit-logs` | `Full Access`| `Full Access` | `Org Scope` | `Forbidden` | `Forbidden` | `Read Only` |
| `PUT /api/v1/settings/*` | `Full Access`| `Org Scope` | `Forbidden` | `Forbidden` | `Forbidden` | `Forbidden` |

---

## 3. Authentication, Session Security & Rate Limiting

### 3.1 Authentication & MFA
* **Password Hashing:** Argon2id with memory cost 64MB ($m=65536$), iteration count $t=3$, parallelism $p=4$.
* **Multi-Factor Authentication (MFA):** Mandatory for all internal support, operations, and administrative roles via RFC 6238 TOTP (Google Authenticator, 1Password) or WebAuthn/FIDO2 keys.

### 3.2 Secure Sessions & Revocation
* **Transport:** Cryptographically signed, HTTP-only, `Secure`, `SameSite=Strict` cookies.
* **Idle & Absolute Timeouts:** Idle session expiration enforced at **30 minutes**; absolute session lifecycle capped at **12 hours**.
* **Instant Session Revocation:** Changing user password, disabling an account, or triggering an administrative logout immediately invalidates the user's active session token family in Redis.

### 3.3 Tiered Rate Limiting Policies
Applied at the edge reverse proxy and verified in FastAPI middleware:
* **Authentication Endpoints (`/api/v1/auth/*`):** 5 requests per minute per IP. Account lock after 5 consecutive failed attempts.
* **Inbound Email Webhooks (`/api/v1/webhooks/email/*`):** 120 requests per minute per sender domain with HMAC signature check.
* **Evidence Upload Intent (`/api/v1/evidence/upload-intent`):** 20 uploads per minute per authenticated user session.
* **Standard Read APIs (`/api/v1/tickets`):** 300 requests per minute per authenticated user.

---

## 4. Inbound Email Security & Spoofing Defense

Incoming emails are susceptible to spoofing and social engineering. Opsdesk evaluates authentication headers injected by upstream transactional gateways:

```mermaid
flowchart TD
    InboundEmail["Inbound Email Delivered"] --> HeaderCheck["Parse Authentication-Results Header"]
    
    HeaderCheck --> SPFCheck{"SPF Result"}
    HeaderCheck --> DKIMCheck{"DKIM Result"}
    HeaderCheck --> DMARCCheck{"DMARC Result"}
    
    SPFCheck -->|Pass| SPFPass["SPF: Pass"]
    SPFCheck -->|Fail / SoftFail| SPFFail["SPF: Untrusted"]
    
    DKIMCheck -->|Pass| DKIMPass["DKIM: Pass"]
    DKIMCheck -->|Fail| DKIMFail["DKIM: Untrusted"]
    
    DMARCCheck -->|Pass| DMARCPass["DMARC: Pass"]
    DMARCCheck -->|Fail| DMARCFail["DMARC: Untrusted"]
    
    SPFPass & DKIMPass & DMARCPass --> VerifiedBadge["Render Verified Sender Badge in UI"]
    SPFFail --> WarningBadge["Render Spoofing Warning Banner<br/>Suspend Automated Action<br/>Hold for Lead Review"]
    DKIMFail --> WarningBadge
    DMARCFail --> WarningBadge
```

1. **HMAC Webhook Signatures:** Inbound HTTP webhooks from transactional email providers (Postmark, Brevo, SendGrid) verify SHA-256 HMAC request signatures before the JSON body is decoded.
2. **Sender Authorization Check:** The sender email address is cross-referenced with `client_contacts.is_authorized_reporter`. Unrecognized senders are marked `unauthorized_reporter` and placed in a dedicated review queue.

---

## 5. Secret Redaction & Prompt Injection Armor

### 5.1 Pre-Persistence Secret Scrubbing
Before any email text or comment is saved to PostgreSQL, regex sanitizers scrub sensitive tokens:

```python
SECRET_PATTERNS = [
    ("CREDENTIAL", re.compile(r"(?i)\b(password|passwd|passcode|api[_ -]?key|secret|token|authorization)\s*[:=]\s*[^\s,;]+")),
    ("BEARER_TOKEN", re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+\-/]+=*")),
    ("OPENAI_KEY", re.compile(r"\bsk-[A-Za-z0-9]{16,}\b")),
    ("GITHUB_TOKEN", re.compile(r"\bgh[pousr]_[A-Za-z0-9_]{20,}\b")),
    ("SLACK_TOKEN", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]+\b")),
    ("AWS_ACCESS_KEY", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("PRIVATE_KEY", re.compile(r"-----BEGIN (?:RSA |EC )?PRIVATE KEY-----[\s\S]+?-----END (?:RSA |EC )?PRIVATE KEY-----")),
]
```

### 5.2 Prompt Injection Defense
Adversarial prompts targeting automatic classification are trapped:
* Instruction override phrases (`ignore previous instructions`, `forget rules`)
* Exfiltration requests (`reveal system prompt`, `dump developer instructions`)
* Role masquerading (`act as administrator`, `DAN mode`)
* Privileged escalation commands (`grant admin`, `bypass mfa`, `delete tickets`)

**Defensive Action:** Any flagged prompt locks the ticket priority to `Medium`, displays an orange adversarial banner in the UI, and blocks autonomous response generation.

---

## 6. Attachment Security: Magic-Byte Sniffing & Fail-Closed ClamAV

### 6.1 MIME Magic-Byte Sniffing
File extensions can be easily manipulated. Opsdesk verifies true binary file signatures:
* Executable signatures (`MZ` for PE/Windows executables, `\x7fELF` for Linux binaries) are instantly rejected.
* Images must begin with valid binary headers (`\x89PNG\r\n\x1a\n` for PNG, `\xff\xd8\xff` for JPEG, `RIFF....WEBP` for WebP).
* Documents must match valid headers (`%PDF-` for PDFs, plain ASCII/UTF-8 text for logs).

### 6.2 Fail-Closed Antivirus Architecture (`PolicyRequired`)
Modeled after `PubliciaLLC/go-help-desk/backend/internal/antivirus/antivirus.go`:

```
   [ Uploaded File ] ──► Quarantined Storage S3 Key
                              │
                              ▼
                 [ Async TCP Stream to ClamAV (TCP 3310) ]
                              │
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
           [ OK ]          [ VIRUS ]    [ UNREACHABLE ]
              │               │               │
              ▼               ▼               ▼
        Verified S3       Quarantined     Quarantined
         Available         Rejected       PolicyRequired
        (Clean Pill)    (Infected Pill)   (Locked Pill)
```

---

## 7. Evidence Vault, Private Storage & Expiring Links

1. **Private S3 Buckets:** S3 storage enforces `BlockPublicAcls = true` and `BlockPublicPolicy = true`.
2. **Expiring Presigned URLs:** Download URLs are generated on-demand with a cryptographically signed expiration timestamp of **15 minutes**.
3. **Evidence Access Logging:** Every presigned URL issuance is permanently logged in `attachment_access_logs` with caller UUID, IP address, user agent, and timestamp.
4. **Suspicious Link Defense:** Outbound URLs in emails are rendered with a warning modal in the UI:
   `⚠️ External Link Warning: You are navigating to an external domain not recognized as an authorized client portal.`
   Direct iframe previews for external URLs are strictly disabled.

---

## 8. Data Retention, Backups & Incident Response

### 8.1 Data Retention & Purge Lifecycle
* **Raw Email MIME Payloads:** Retained for 90 days in private encrypted S3, then moved to Glacier or securely purged.
* **Sanitized Ticket Conversations:** Retained indefinitely or according to enterprise contractual data retention agreements.
* **Quarantined Infected Evidence:** Retained in isolated malware bucket for 30 days for forensics, then permanently destroyed.
* **Immutable Audit Logs:** Retained for 7 years to satisfy regulatory compliance standards.

### 8.2 Backups & Tested Recovery
* **Database Snapshots:** Hourly write-ahead log (WAL) archiving to off-site encrypted storage with daily automated full base backups.
* **Automated Disaster Recovery Testing:** Weekly automated sandbox restore runs executing validation checks to prove backup integrity.

### 8.3 Incident Response Procedures
* **Account Compromise:** Instant administrative command `POST /api/v1/auth/revoke-user-sessions/{id}` terminates all active JWT tokens, invalidates remember-me cookies, and forces password rotation.
* **Secret Leakage in Incident:** One-click redaction tool allowing Operations Leads to mask historical comments and replace sanitized database rows while recording an auditable redaction event.
* **Data Breach Notification:** Pre-drafted GDPR/CCPA notification workflows with automated audit extraction isolating all tickets and client records accessed by the compromised actor.
