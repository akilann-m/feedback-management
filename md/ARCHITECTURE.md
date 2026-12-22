# System Architecture — Opsdesk v3.0

Opsdesk follows a **containerized three-tier architecture**: a React + TypeScript Single Page Application (SPA) served behind Nginx, an asynchronous FastAPI REST API, PostgreSQL 16 for relational persistence, and Redis 7 for token revocation, deduplication, and background task queues.

Every filter, permission check, ticket query, and project taxonomy is resolved dynamically from PostgreSQL rather than hardcoded in the frontend.

---

## 1. Container & Network Topology

```mermaid
flowchart LR
    Browser["Web Browser<br/>(React 19 + GSAP + Recharts)"] -->|HTTP :5173| Nginx["Frontend Nginx Container<br/>(Static SPA + /api Reverse Proxy)"]
    Nginx -->|/api/v1/*| API["Backend FastAPI Container<br/>(Uvicorn ASGI :8000)"]
    API -->|Async SQLAlchemy 2.0| PG[("PostgreSQL 16<br/>Port 5439 -> 5432")]
    API -->|JTI Blacklist / Dedup / Queue| Redis[("Redis 7<br/>Port 6379")]
    Worker["ARQ Background Worker<br/>(Auto-Close Cron & Jobs)"] --> PG
    Worker --> Redis
    API -->|Private Binary Files| Vault[("Evidence Vault Volume<br/>Signed File Tokens")]
    API -.->|Optional Clamd Stream| ClamAV["ClamAV Scanner<br/>(Security Profile :3310)"]
```

- **Same-Origin Gateway:** Nginx handles both static asset delivery and `/api/v1/*` API proxying on port `5173`. Because the UI and API share one origin, `HttpOnly` JWT cookies work directly across localhost and LAN testing (`10.x.x.x` / `192.168.x.x`).
- **Automated Schema Upgrades:** On container startup, the backend executes `alembic upgrade head` before booting Uvicorn, then seeds baseline permission keys (`30` total), default roles, and baseline workflow statuses if absent.

---

## 2. Backend Module Layout (`backend/app/`)

Rather than placing all endpoints into large monolithic files, each domain is split into focused routers, schemas, and serializers:

```text
backend/app/
├── main.py                  # FastAPI bootstrap, lifespan seeding, CORS & security headers
├── worker.py                # ARQ worker running auto_close_released_tickets every 15 mins
├── core/
│   ├── config.py            # Environment settings (DB, Redis, JWT secrets, SMTP, ClamAV)
│   ├── deps.py              # Current user auth, dynamic RBAC evaluation & hierarchy checks
│   ├── sanitizer.py         # Text sanitization & inbound email quoted-reply cleanup
│   └── security.py          # Argon2 hashing, JWT tokens, signed vault URLs & Redis pool
├── db/
│   ├── base.py              # Declarative SQLAlchemy Base
│   ├── session.py           # AsyncEngine (pool_pre_ping=True) & AsyncSessionLocal
│   └── seed.py              # Idempotent seeding for 6 preset roles, 30 permissions & statuses
├── models/
│   ├── rbac.py              # Role, Permission, RolePermission, User, Team, TeamMembership
│   ├── project.py           # Project (with slug & space_type), ProjectTeam, ProjectMembership, Module, Category, WorkflowStatus
│   └── ticket.py            # Ticket, TicketComment, MeetingNote, Attachment, EmailLog, EmailRoute, Mailbox, AuditLog
├── services/
│   ├── audit_service.py     # Activity ledger writer & soft-delete recovery helper
│   └── email_service.py     # Pluggable email sender (SMTP, Gmail, Office365, SendGrid, console, mock)
└── modules/
    ├── auth/                # setup-admin, login (email or user ID), register, refresh, logout, profile
    ├── rbac/                # Dynamic roles matrix, SQL-filtered user/team lookups, user access overrides
    ├── projects/            # Projects CRUD (slug or UUID lookup), exclusive modules/categories, statuses, hub analytics
    ├── tickets/             # /tickets/meta, /tickets/survey-charts, /tickets/export.xlsx, ticket CRUD, comments & meetings
    ├── email_ingestion/     # Inbound email webhook with Redis deduplication
    ├── email_notifications/ # Module email routing rules, source mailboxes & delivery logs
    ├── evidence_vault/      # Attachment uploads, MIME/ClamAV checks & signed file downloads
    └── audit_logging/       # Audit filter/trace queries, CSV export & soft-delete recovery
```

### Dynamic Slug Routing & SQL-Level Filtering
- **Readable Project URLs (`slug`):** Every project generates a unique URL slug from its name (for example `CAG_v2` -> `/projects/cag_v2`). The backend `get_project_or_404` resolver accepts either a slug or a raw UUID, so renamed projects update cleanly without breaking older bookmarks.
- **Database-Driven Queries:** Space filters (`?space_type=external|internal`), non-client staff lookups (`?exclude_archetype=client`), project eligibility checks (`?eligible_for_project_id=...`), unassigned teams (`?exclude_project_id=...`), and severity/source metadata (`GET /tickets/meta`) execute directly in SQL rather than filtering arrays in browser memory.

---

## 3. Core Database Relationships

```mermaid
erDiagram
    ROLES ||--o{ USERS : assigns
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : defines
    USERS ||--o{ USERS : "reports_to / backup"
    TEAMS ||--o{ TEAM_MEMBERSHIPS : contains
    USERS ||--o{ TEAM_MEMBERSHIPS : belongs

    PROJECTS ||--o{ PROJECT_MODULES : "exclusive modules"
    PROJECTS ||--o{ PROJECT_CATEGORIES : "exclusive categories"
    PROJECTS ||--o{ PROJECT_TEAMS : links
    PROJECTS ||--o{ PROJECT_MEMBERSHIPS : grants
    PROJECTS ||--o{ WORKFLOW_STATUSES : "optional overrides"

    PROJECTS ||--o{ TICKETS : scopes
    WORKFLOW_STATUSES ||--o{ TICKETS : tracks
    TICKETS ||--o{ TICKET_COMMENTS : discusses
    TICKETS ||--o{ ATTACHMENTS : stores
    PROJECTS ||--o{ MEETING_NOTES : documents
```

Detailed table columns, indexes, and foreign-key policies are documented in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).

---

## 4. Frontend Structure & Routes (`frontend/src/`)

Frontend code is grouped by API domain (`src/api/`), UI feature tabs (`src/features/`), shared navigation/modals (`src/components/`), and top-level route pages (`src/pages/`):

| Route | Label / Trigger | Component | Access Guard | What Happens Here |
| :--- | :--- | :--- | :--- | :--- |
| `/login` | — | `LoginPage.tsx` | Public | Initial Super Admin setup, Email or User ID login, self-registration |
| `/admin` | **Projects** | `AdminConsolePage.tsx` | `admin`, `business_support` | External/Internal project cards; clicking a card opens `/projects/:projectSlug` in the same page |
| `/projects/:projectSlug` | *(Project card / Queue button)* | `ProjectDetailPage.tsx` | Project-Scoped (RBAC) | Project workspace with 5 tabs: **Tickets**, **Project Health**, **Modules & Categories**, **People & Teams**, and **Email Alerts** |
| `/support` | **Project Pulse** | `BusinessSupportHubPage.tsx` | `business_support` | Portfolio metrics, blocked counters, and editable client status summaries |
| `/dev` | **Workspace** | `DeveloperWorkspacePage` | `developer` | Assigned & space-granted project cards + tickets assigned directly to the developer |
| `/client` | **Dashboard** | `ClientPortalPage` | `client` | Client's assigned External projects (with space tags hidden) + quick **Raise Feedback** button |
| `/feedback` | **Tickets** / **My Feedback** | `FeedbackWorkspacePage.tsx` | `business_support`, `developer`, `client` | Server-sorted ticket tracker, bulk triage, survey charts, meeting notes & Excel export |
| `/people` | **People & Teams** | `PeopleAndTeamsPage.tsx` | `admin` | Staff registration approval, hierarchy (`reports_to`), direct user access overrides & team rosters |
| `/settings` | **Settings** | `SettingsAndLogsPage.tsx` | `admin`, `business_support` | Workflow statuses, dynamic role matrix (`hierarchy_rank` & permissions), source mailboxes & audit/email logs |
| `/profile` | *(Sidebar footer)* | `ProfilePage.tsx` | All Signed-In Users | Availability state, contact/shift info, Light/Espresso Dark toggle & password change |

---

## 5. Multi-Layered Security Model

1. **Dynamic RBAC (`30` Permission Keys + Hierarchy Rank):** Every API route verifies both global role permissions and per-project overrides (`project_memberships.project_role_id` or `users.preferences.granted_permissions`).
2. **Hierarchy Enforcement (`1–100`):** Users cannot modify accounts, elevate permissions, or grant access equal to or above their own rank (`assert_hierarchy_authority`), preserving Super Admin oversight.
3. **Internal vs. External Space Isolation:** Client users (`dashboard_archetype = client`) are prevented by the database query layer from accessing `internal` space projects, `internal_only` modules/categories, or internal engineering comments, and never see space labels in their UI.
4. **Revocation & Signed File Access:** Logging out stores the token's unique `jti` in Redis so stolen tokens stop working immediately. File downloads require time-limited HMAC signatures tied to the specific attachment.

---

## 6. Concurrency & Team Parallelism

- **Non-Blocking Request Handling:** FastAPI, `asyncpg`, and `redis.asyncio` process requests asynchronously, allowing over 100 concurrent users without blocking threads during I/O or background tasks.
- **Modular Git Ownership:** Separate backend routers (`modules/projects/taxonomy_router.py`, `modules/tickets/analytics_export_router.py`) and separate frontend feature folders (`src/features/projects/`, `src/features/tickets/`) let multiple developers work on different modules in parallel without merge conflicts.
