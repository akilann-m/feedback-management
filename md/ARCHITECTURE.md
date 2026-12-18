# System Architecture — Opsdesk v3.0

Opsdesk v3.0 is built on a **containerized three-tier architecture** pairing a feature-modular React + TypeScript SPA with an asynchronous Python + FastAPI API, PostgreSQL 16 relational persistence, and Redis 7 caching/queueing. Both backend and frontend follow domain boundaries so multiple developers can build features concurrently with minimal merge conflicts.

---

## 1. High-Level Topology

```mermaid
flowchart LR
    Browser["Web Browser<br/>(React 19 + GSAP + Recharts)"] -->|HTTP :5173| Nginx["Frontend Nginx Container<br/>(Static SPA + /api Reverse Proxy)"]
    Nginx -->|/api/v1/*| API["Backend FastAPI Container<br/>(Uvicorn ASGI :8000)"]
    API -->|Async SQLAlchemy 2.0| PG[("PostgreSQL 16<br/>Port 5439 -> 5432")]
    API -->|Session Revocation / Dedup / Queue| Redis[("Redis 7<br/>Port 6379")]
    Worker["ARQ Background Worker<br/>(Auto-Close Cron & Jobs)"] --> PG
    Worker --> Redis
    API -->|Private Binary Files| Vault[("Evidence Vault Volume<br/>Signed File Tokens")]
    API -.->|Optional Clamd Stream| ClamAV["ClamAV Scanner<br/>(Security Profile :3310)"]
```

---

## 2. Technology Stack & Rationale

| Layer | Technology | Version / Spec | Purpose in Platform |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | React + TypeScript | React `^19.2.8`, TS `~6.0.2` | Role-scoped portals, strict typing across schemas and ticket forms |
| **Build & Proxy** | Vite + Nginx | Vite `^8.3.0`, Nginx `1.27-alpine` | Fast bundling (`tsc -b && vite build`) and unified same-origin `/api/v1` proxy |
| **Routing & Data** | React Router + TanStack Query | Router `^7.18.8`, Query `^5.108.7` | Guarded portal routes, automatic cache invalidation after mutations |
| **Motion & Charts** | GSAP + Recharts + Lucide | `@gsap/react ^2.1.2`, `recharts ^3.11.3` | Subtle staggered card/drawer motion (`useStaggerEntrance`) & survey analytics |
| **Backend API** | FastAPI + Pydantic v2 | FastAPI `>=0.115.0`, Python `3.12` | High-throughput async REST endpoints with OpenAPI schemas |
| **ORM & Migrations** | SQLAlchemy Async + Alembic | SQLAlchemy `>=2.0.36`, `asyncpg` | Strongly-typed async relational queries and schema versioning (`pool_pre_ping=True`) |
| **Database** | PostgreSQL | `postgres:16-alpine` | ACID transactions, JSONB custom fields/preferences, relational RBAC |
| **Cache & Worker** | Redis + ARQ | `redis:7-alpine`, `arq >=0.26.1` | JWT JTI revocation, webhook deduplication, scheduled auto-close worker |
| **Security & Export** | Argon2-cffi, PyJWT, OpenPyXL | `HS256` HTTP-only cookies | Password hashing, short-lived access + refresh rotation, `.xlsx` exports |

---

## 3. Backend Modular Structure

Located under `backend/app/`, oversized routers are decomposed into single-responsibility schemas, serializers, and sub-routers stitched via lightweight barrel `router.py` modules:

```text
backend/app/
├── main.py                  # FastAPI app, lifespan bootstrap seeding, security headers
├── worker.py                # ARQ worker (auto_close_released_tickets cron)
├── core/
│   ├── config.py            # Environment settings (PostgreSQL, Redis, JWT, SMTP, ClamAV)
│   ├── deps.py              # Auth dependencies, dynamic space checks & hierarchy authority
│   ├── sanitizer.py         # Text sanitization & email thread quote stripping
│   └── security.py          # Argon2 hashing, JWT creation/decoding, signed file tokens, Redis client
├── db/
│   ├── base.py              # Declarative SQLAlchemy Base
│   ├── session.py           # AsyncEngine (pool_pre_ping=True) & AsyncSessionLocal
│   └── seed.py              # Idempotent role presets, 30 permission keys, 9 default workflow statuses
├── models/
│   ├── rbac.py              # Role, Permission, RolePermission, User (with granted_permissions), Team, TeamMembership
│   ├── project.py           # Project, ProjectTeam, ProjectMembership, ProjectModule, ProjectCategory, WorkflowStatus
│   └── ticket.py            # Ticket, TicketComment, MeetingNote, Attachment, EmailDeliveryLog, EmailRoute, SourceMailbox, AuditLog
├── services/
│   ├── audit_service.py     # Structured audit trail writer + recovery helpers
│   └── email_service.py     # Pluggable email dispatcher (mock, console, SMTP/Gmail/Office365/SendGrid)
└── modules/
    ├── auth/
    │   ├── schemas.py       # Pydantic request payloads (SetupAdmin, Register, Login, Profile, Password)
    │   ├── helpers.py       # Username normalization/uniqueness, user serialization & auth cookie writer
    │   ├── auth_router.py   # /setup-status, /setup-admin, /register, /login (email or User ID), /refresh, /logout, /me
    │   ├── profile_router.py# /profile, /change-password, /preferences, /availability
    │   └── router.py        # Composes auth + profile routers & re-exports username helpers
    ├── rbac/
    │   └── router.py        # Dynamic roles, permission catalog, user hierarchy & direct space grants, team rosters
    ├── projects/
    │   ├── schemas.py       # Project, membership, taxonomy, status, and health payloads
    │   ├── serializers.py   # Shared project serialization helpers
    │   ├── projects_router.py     # Space/project CRUD, teams & hierarchical member assignments
    │   ├── taxonomy_router.py     # Per-project exclusive modules & categories
    │   ├── statuses_router.py     # Dynamic workflow status configuration
    │   ├── schema_hub_router.py   # /ticket-schema, /dashboards/business-support, /dashboards/developer-team
    │   └── router.py        # Composes all 4 project sub-routers under consistent prefixes
    ├── tickets/
    │   ├── schemas.py       # TicketCreate, TicketUpdate, BulkUpdate, CommentCreate, MeetingNoteCreate
    │   ├── serializers.py   # Perspective-scoped ticket serialization & routing preview builder
    │   ├── analytics_export_router.py # /tickets/survey-charts & /tickets/export.xlsx (registered before /{ticket_id})
    │   ├── tickets_router.py          # Sequential serial_no creation, sorted listing, detail, update & bulk actions
    │   ├── comments_meetings_router.py# Scoped comments & project meeting notes
    │   └── router.py        # Composes all ticket sub-routers in deterministic route order
    ├── email_ingestion/router.py      # Deterministic webhook ingestion & thread tracker
    ├── email_notifications/router.py  # Per-project email routing, source mailboxes, delivery logs & retries
    ├── evidence_vault/router.py       # Signed attachment uploads/downloads + MIME/ClamAV scanner
    └── audit_logging/router.py        # Audit filter, ID trace, CSV export & soft-delete recovery
```

---

## 4. Core Data Model Architecture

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

---

## 5. Frontend Architecture & Navigation

Located under `frontend/src/`, the client uses a clean separation between domain API modules (`src/api/`), feature components (`src/features/`), shared global widgets (`src/components/`), and thin page shells (`src/pages/`):

### Directory Structure

```text
frontend/src/
├── api/                     # Typed fetch wrappers & interfaces split by domain
│   ├── client.ts            # Shared apiFetch helper with credentials & error normalization
│   ├── auth.ts              # Archetype, RoleSummary, UserProfile
│   ├── projects.ts          # SpaceType, ProjectItem, ProjectModuleItem, ProjectCategoryItem, WorkflowStatusItem
│   └── tickets.ts           # Severity, TicketRow
├── lib/
│   ├── api.ts               # Re-export barrel preserving backwards compatibility across imports
│   └── motion.ts            # Reusable GSAP fluid motion hooks (stagger, modal spring, tab transitions, sidebar & row waterfall)
├── context/
│   └── AuthContext.tsx      # Session state, hasPermission(key), refreshUser()
├── components/              # Cross-page layout & drawers
│   ├── AppShell.tsx         # Role-scoped sidebar, logout footer & global quick-raise header button
│   ├── DynamicTicketModal.tsx
│   ├── ProjectManageModal.tsx
│   └── TicketDetailDrawer.tsx
├── features/                # Feature-sliced UI sub-components & tabs
│   ├── people/              # types.ts, AddUserModal.tsx, EditUserAccessModal.tsx, AddTeamModal.tsx
│   ├── profile/             # constants.ts, ProfileHeaderCard.tsx, ProfileDetailsTab.tsx, SecurityPreferencesTab.tsx, RoleTeamsProjectsTab.tsx
│   ├── settings/            # WorkflowStatusesTab.tsx, RolesMatrixTab.tsx, MailboxesTab.tsx, AuditAndEmailLogsTab.tsx
│   └── tickets/             # types.ts, TicketSurveyCharts.tsx, TicketFilterBar.tsx, TicketTable.tsx, TicketBulkBar.tsx, MeetingNotesModal.tsx
└── pages/                   # Route containers wired in App.tsx
```

### Portal Routes & Guards

| Route | Sidebar Label | Component | Audience / Guard | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `/login` | — | `LoginPage.tsx` | Public | Initial Super Admin setup, Email/User ID Sign In, and Self-Registration |
| `/admin` | **Projects** | `AdminConsolePage.tsx` | `admin`, `business_support` | Projects & Spaces grid + `ProjectManageModal` (Modules, People/Teams, Email Alerts) |
| `/support` | **Project Pulse** | `BusinessSupportHubPage.tsx` | `admin`, `business_support` | Cross-project portfolio metrics, workload cards & project health overview |
| `/dev` | **Workspace** | `DeveloperWorkspacePage` (`RoleHomePages.tsx`) | `developer` | Accessible projects (assigned + granted spaces) + personal ticket queue |
| `/client` | **Dashboard** | `ClientPortalPage` (`RoleHomePages.tsx`) | `client` | Assigned external projects (space labels hidden) + Raise Feedback CTA |
| `/feedback` | **Tickets** / **My Feedback** | `FeedbackWorkspacePage.tsx` | All Authenticated | Sortable/filterable ticket table, bulk triage, survey charts, meeting notes & Excel export |
| `/people` | **People & Teams** | `PeopleAndTeamsPage.tsx` | `admin` | Staff approval queue, User hierarchy & direct Access overrides, Team roster management |
| `/settings` | **Settings** | `SettingsAndLogsPage.tsx` | `admin`, `business_support` | Workflow Statuses, Dynamic Roles Matrix, Source Mailboxes, Audit & Email Logs |
| `/profile` | *(Footer click)* | `ProfilePage.tsx` | All Authenticated | Availability selector, editable profile & shift info, Light/Dark theme toggle, password change |

### Visual Theme System (`index.css`)
- **Default Light Theme**: Warm Beige (`#F5EFE6` canvas, `#FCF9F4` cards, `#2C1E16` espresso sidebar, `#8B5A2B` saddle brown primary actions).
- **Dark Theme**: Espresso Dark (`#19110C` canvas, `#231912` cards, `#B88655` warm tan accents), toggled inside **Profile -> Security & Preferences**.

---

## 6. Parallel Developer Ownership & Concurrency

To avoid Git merge conflicts when multiple engineers build features simultaneously:
1. **Isolated Domain Ownership**: Backend developers work inside independent feature folders (`modules/projects/taxonomy_router.py`, `modules/tickets/analytics_export_router.py`, `modules/auth/profile_router.py`), and frontend developers work inside `src/features/<domain>/` + `src/api/<domain>.ts` without editing shared monolithic page files.
2. **Barrel Compatibility**: `modules/*/router.py` and `src/lib/api.ts` act as stable import seams so external consumers never break during internal refactors.
3. **Production Concurrency Readiness**: Async FastAPI handlers, async PostgreSQL connection pooling (`asyncpg`), stateless JWT verification with Redis JTI revocation, and an out-of-band ARQ background worker allow `100+` concurrent users across multi-project tenants without blocking request threads. For exact table/column definitions see [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md); for infrastructure and scaling settings see [DEVOPS_DEPLOYMENT.md](DEVOPS_DEPLOYMENT.md).

---

## 7. Security Controls

1. **HTTP-Only Cookie Auth + Redis Revocation**: JWT `access_token` (60 min) and `refresh_token` (7 days) include unique `jti` claims; logout revokes JTIs in Redis for their remaining TTL.
2. **Dynamic Space & Direct User Permissions**: Beyond project memberships, Super Admins can grant `project:view_internal`, `project:view_external`, or `project:view_all` either on a custom role or directly on an individual user (`users.granted_permissions`), checked centrally in `core/deps.py`.
3. **Hierarchy Rank Enforcement (`assert_hierarchy_authority`)**: Users cannot create, elevate, or assign permissions/projects equal to or above their own `hierarchy_rank` unless holding `super_admin` (`rank = 100`).
4. **Hard Space Boundary**: Client accounts (`dashboard_archetype = client`) are rejected at the API layer if assigned to `internal` projects, cannot query `internal` space projects, and cannot view `internal_only` modules, categories, or internal comments.
5. **Evidence Vault Controls**: Rejects dangerous executable extensions/MIME types, streams optional ClamAV antivirus inspection, and issues time-limited signed download URLs (`evidence/{id}/file?token=...`).

---

## 8. Tech Stack Deep-Dive (Functional Mechanics)

### Frontend & Edge Delivery
- **React 19 + TypeScript (`frontend/src/`)**: Provides strict compile-time typing across API payloads (`src/api/*.ts`) and dynamic schema-driven forms (`DynamicTicketModal.tsx`). Splitting pages into `src/features/{people,profile,settings,tickets}/` isolates state and avoids cross-feature regressions.
- **Vite 8 (`npm run build`)**: Runs `tsc -b && vite build` to verify TypeScript project references and produce content-hashed production bundles (`dist/assets/*`, including Vite-imported transparent brand logos from `src/assets/`).
- **Nginx `1.27-alpine` (`frontend/nginx.conf`)**: Serves the compiled static SPA and reverse-proxies `/api/v1/*` to `backend:8000` inside Docker. Keeping browser traffic on one origin (`http://localhost:5173`) allows `HttpOnly` JWT cookies to travel automatically with zero cross-origin friction.
- **React Router 7 + TanStack Query 5**: React Router guards portals by `dashboard_archetype`, while TanStack Query caches server responses (`staleTime: 10s`) and invalidates targeted keys (`['tickets']`, `['projects']`, `['bs-hub']`, `['rbac-users']`) right after mutations or deletes.
- **GSAP (`@gsap/react`, `src/lib/motion.ts`) + Recharts + Lucide**: GSAP drives GPU-composited (`force3D: true`), reduced-motion-safe entrances (`useStaggerEntrance`, `useModalEntrance`, `useSlideReveal`, `useTabPanelTransition`, `useSidebarEntrance`, `useListRowRipple`), while Recharts renders live module/severity/status charts in **Survey Charts**.

### Backend, Data & Background Processing
- **FastAPI + Pydantic v2 (`backend/app/modules/`)**: Asynchronous ASGI HTTP handlers validate every input schema with Pydantic, attach per-request security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), and auto-generate Swagger docs (`/docs`).
- **PostgreSQL 16 + Async SQLAlchemy 2.0 (`asyncpg`)**: Stores **21 normalized tables** (full schema & wiring in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md)). Relational foreign keys enforce hard integrity (`RESTRICT` on statuses in use, `CASCADE` on project teardown, `SET NULL` when deleting optional module/category metadata), while `JSONB` columns store per-user `granted_permissions`, UI column preferences, email lists, and ticket `custom_fields`.
- **Redis 7 + ARQ (`worker.py`)**: Redis acts as a fast in-memory store for `revoked_jti:*` logout blacklisting and `email_dedup:*` webhook deduplication, while ARQ runs scheduled background transitions (`auto_close_released_tickets` every 15 minutes) completely decoupled from API request latency.
- **Argon2-cffi + PyJWT (`security.py`)**: Passwords hash with Argon2id; login sets short-lived `access_token` (`60m`) and `refresh_token` (`7d`) `HS256` JWTs in `HttpOnly` cookies.
- **OpenPyXL + Evidence Vault + ClamAV**: `tickets/analytics_export_router.py` streams filtered `.xlsx` workbooks directly into HTTP responses; `evidence_vault/router.py` checks file extensions/MIME/size (`50 MB` max), runs ClamAV inspection (`optional` or `required` policy), persists binaries to `vault_data`, and issues HMAC-signed download URLs.
- **Docker Compose (`compose.yaml`)**: Orchestrates `postgres`, `redis`, `backend`, `worker`, `frontend`, and the optional `--profile security` `clamav` container with health-gated startup (`condition: service_healthy`).
