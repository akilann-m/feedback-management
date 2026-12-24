<div align="center">

# Opsdesk v3.0 — Multi-Space Feedback & Delivery Platform

**100% Manual Bug Tracking · Dynamic Per-Project Taxonomies · Role-Scoped Portals**

![Python](https://img.shields.io/badge/Python-3.12%2B-8B5A2B?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Async-6E451F?style=for-the-badge&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19%20%2B%20TypeScript-2C1E16?style=for-the-badge&logo=react&logoColor=F7EFE4)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-563C2D?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7%20%2B%20ARQ-8B5A2B?style=for-the-badge&logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-3D2B20?style=for-the-badge&logo=docker&logoColor=white)

*Built as an operational bridge between **Clients**, **Business Support**, **Developer Teams**, and **Admins** — with zero AI automation and strict Internal vs. External project isolation.*

</div>

---

## Why Opsdesk?

Generic issue trackers flatten internal engineering tasks and external client projects into rigid shared workflows. **Opsdesk v3.0** separates **Internal Spaces** (R&D, DSA, DevOps, QA) from **External Spaces** (client portals & delivery products), allowing each project to define its **own exclusive modules, categories, email routes, and role overrides** — while **Business Support** maintains live cross-project health and translates client feedback into actionable engineering briefs.

---

## Core Architecture & Flow

```mermaid
flowchart LR
    Client["Client Dashboard<br/>(External Projects Only)"] -->|Submit Feedback| BS["Project Pulse<br/>(Translate + Route + Health)"]
    Dev["Developer Workspace<br/>(Assigned + Space-Granted Projects)"] <-->|Manual Status + Brief| BS
    Admin["Projects & People<br/>(Spaces + Dynamic RBAC)"] -->|Configure & Assign| BS
    BS --> API["FastAPI + PostgreSQL 16 + Redis 7"]
    Dev --> API
    Client --> API
    API -->|Auto-Close Cron| ARQ["ARQ Worker"]
    API -->|Signed URLs + Vault| Vault["Evidence Vault"]
```

---

## Role-Scoped Portals

| Role Archetype | Dedicated Route | Primary Capabilities | Isolation & Guardrails |
| :--- | :--- | :--- | :--- |
| **Admin / Super Admin** | `/admin`, `/projects/:projectSlug`, `/people`, `/settings` | Create Internal/External projects; click any Project card to open its dedicated project workspace (`/projects/:projectSlug`, e.g., `/projects/cag_v2`) in the same page for exclusive **Tickets**, **Project Health**, **Modules & Categories**, **People & Teams**, and **Email Alerts**; approve pending staff & define dynamic RBAC roles | Hierarchy rank enforcement (`1–100`); per-project scoped workspaces replacing unified Admin Tickets / Project Pulse clutter |
| **Business Support** | `/support`, `/admin`, `/feedback` | Monitor live open/blocked/closed health across projects & teams (**Project Pulse**), write **BS Translated Briefs**, set deadlines/owners, curate client updates | Cross-space visibility; keeps internal engineering briefs hidden from clients |
| **Developer Teams** | `/dev`, `/feedback` | View assigned projects (plus any Internal/External space grants configured by Super Admin), post internal engineering notes, raise blockers, upload resolution proof, sort & triage **Tickets** | Scoped to assigned projects/teams plus explicit role or per-user space permissions |
| **Client Stakeholders** | `/client`, `/feedback` | Self-register with instant portal access, submit observations on project-specific modules, track simplified status labels in **My Feedback**, export Excel (`.xlsx`) | Blocked from `internal` spaces, `internal_only` modules, internal comments, and space visibility labels (`Internal`/`External` hidden in Client UI) |
| **All Users** | `/profile` | Open Profile from the sidebar footer, configure **Availability** (`Available`, `On Break`, `Offline`, `On Leave`), edit shift/contact/backup details, toggle **Light / Espresso Dark** theme, change password | No top-bar clutter; click-to-cycle disabled to prevent accidental status flips |

---

## Key Capabilities

- **Multi-Space Project Isolation & Dynamic Permissions**: Hard boundary between `internal` and `external` spaces, paired with `project:view_internal`, `project:view_external`, and `project:view_all` role keys plus per-user permission overrides (**People & Teams -> Access**).
- **Per-Project Dynamic Taxonomies**: Every project has its own modules, categories, default severities, visibility scopes (`all` / `internal_only`), and module-level `To`/`CC` email routes.
- **100% Manual Bug & Feedback Tracking**: Sequential per-project `serial_no` starting at `1`, ascending/descending server-side sorting across all table columns, deterministic workflow statuses (`requires_deadline`, `requires_remarks`, `client_label`, `auto_close_hours`), and **zero AI inference** (`ai_enabled: false`).
- **Flexible Identity & Auth**: Sign in using either **Work Email** or **User ID** (`username`), backed by Argon2 password hashing, HTTP-only JWT cookies, and Redis JTI revocation.
- **Evidence Vault & Inbound Email**: Private file storage with magic-byte MIME validation, signed download tokens, Redis-deduplicated email webhooks, and outbound delivery retries.
- **Audit Trail & Soft-Delete Recovery**: Searchable, trace-by-ID activity logs, CSV export, and one-click ticket recovery.
- **Warm Brown & Beige UI**: Clean Warm Beige (`#F5EFE6`) and Espresso Brown (`#2C1E16`) palette with Espresso Dark mode (toggled inside **Profile -> Security & Preferences**) and GSAP motion.

---

## Documentation Hub (`/md`)

Documentation is organized into two folders: **Developer & Technical Docs** ([`md/developers/`](md/developers/README.md)) and **Client & Stakeholder Docs** ([`md/clients/`](md/clients/README.md)).

### For Developers, Architects & Operations ([`md/developers/`](md/developers/))
| Document | Audience | Description | Link |
| :--- | :--- | :--- | :--- |
| **Database Schema & Migrations** | Devs, DBAs, Architects | All 21 PostgreSQL tables, Alembic migration changelog, pool/TTL settings & Redis wiring | [md/developers/DATABASE_SCHEMA.md](md/developers/DATABASE_SCHEMA.md) |
| **Tech Stack & Roles** | Leadership, Devs, Architects | Every frontend, backend, database, security & DevOps tool and its exact role | [md/developers/TECH_STACK.md](md/developers/TECH_STACK.md) |
| **System Architecture** | Architects, Tech Leads | Stack breakdown, modular backend/frontend layout, security & concurrency model | [md/developers/ARCHITECTURE.md](md/developers/ARCHITECTURE.md) |
| **Developer Onboarding Guide** | Engineers | Local setup, tests, parallel module ownership map & coding guardrails | [md/developers/DEVELOPER_GUIDE.md](md/developers/DEVELOPER_GUIDE.md) |
| **DevOps & Deployment Guide** | DevOps, SRE | Docker Compose topology, `.env` config, pooling, backups & scaling | [md/developers/DEVOPS_DEPLOYMENT.md](md/developers/DEVOPS_DEPLOYMENT.md) |
| **Internal Operations Playbook** | Business Support, Devs, QA | Triage workflow, BS Translated Briefs, SLA alerts, blockers & meetings | [md/developers/INTERNAL_OPERATIONS_PLAYBOOK.md](md/developers/INTERNAL_OPERATIONS_PLAYBOOK.md) |
| **Admin & Manager Governance** | Managers, Admins, Super Admins | Internal/External spaces, custom roles matrix, SLA timers & audit recovery | [md/developers/ADMIN_GOVERNANCE_GUIDE.md](md/developers/ADMIN_GOVERNANCE_GUIDE.md) |
| **FRD** | Engineering, QA, PMs | Detailed functional specifications (`FR-1` through `FR-6`) | [md/developers/FRD.md](md/developers/FRD.md) |
| **Security & Feature Evaluation** | Tech Leads, Admins | Review of external branch fixes (required vs. optional/deferred changes) | [md/developers/SECURITY_AND_FEATURE_EVALUATION_REPORT.md](md/developers/SECURITY_AND_FEATURE_EVALUATION_REPORT.md) |

### For Clients & Stakeholders ([`md/clients/`](md/clients/))
| Document | Audience | Description | Link |
| :--- | :--- | :--- | :--- |
| **Client User Guide** | Client Stakeholders, SPOCs | Registration, raising feedback, client status labels, sorting & Excel exports | [md/clients/CLIENT_USER_GUIDE.md](md/clients/CLIENT_USER_GUIDE.md) |
| **Project Flow** | All Stakeholders, Faculty | End-to-end onboarding, ticket lifecycle, SLA rules, and role workflows | [md/clients/PROJECT_FLOW.md](md/clients/PROJECT_FLOW.md) |
| **Target Audience** | Product, Leadership | Internal/External spaces, stakeholder personas, and dynamic role hierarchy | [md/clients/TARGET_AUDIENCE.md](md/clients/TARGET_AUDIENCE.md) |
| **BRD** | Business Sponsors, PMs | Business objectives, problem statement, scope boundaries, and governance | [md/clients/BRD.md](md/clients/BRD.md) |

---

## Quick Start (Docker Compose)

```bash
# 1. Start PostgreSQL 16, Redis 7, FastAPI Backend, ARQ Worker, and Frontend Nginx
docker compose up -d --build

# 2. Verify services & API health
curl http://localhost:5173/api/v1/health
```

- **Web Portal**: `http://localhost:5173`
- **Backend OpenAPI Docs**: `http://localhost:8000/docs`
- **PostgreSQL (Host Port)**: `127.0.0.1:5439` (`opsdesk`)
- **Redis**: `127.0.0.1:6379`

> **First-Time Bootstrap**: Opsdesk starts with a clean database (no dummy projects or sample users). On first launch, `http://localhost:5173` prompts you to create the initial **Super Admin** account, or lets Clients and Staff self-register.

---

## Local Development & Testing

```bash
# Frontend build & lint
cd frontend
npm ci
npm run build
npm run lint

# Backend integration tests (runs against isolated opsdesk_test database)
cd ../backend
pytest tests -v
```

---

## Repository Layout (Modular Parallel-Dev Structure)

```text
.
├── assets/                           # Source IITM Pravartak logo & favicon assets
├── backend/
│   ├── app/
│   │   ├── core/                     # Config, deps & hierarchy checks, security, sanitizer
│   │   ├── db/                       # Async SQLAlchemy engine & idempotent seed catalog
│   │   ├── models/                   # Domain ORM models (rbac, project, ticket)
│   │   ├── services/                 # Audit trail & pluggable email dispatcher
│   │   └── modules/
│   │       ├── auth/                 # schemas, helpers, auth_router, profile_router, barrel router
│   │       ├── projects/             # schemas, serializers, projects/taxonomy/statuses/schema_hub routers
│   │       ├── tickets/              # schemas, serializers, tickets/analytics_export/comments_meetings routers
│   │       ├── rbac/                 # Dynamic roles, permission catalog, user access overrides, teams
│   │       ├── email_ingestion/      # Deterministic inbound email webhook & thread matcher
│   │       ├── email_notifications/  # Module email routes, mailboxes, delivery logs & retries
│   │       ├── evidence_vault/       # Private binary uploads, magic-byte check & signed downloads
│   │       └── audit_logging/        # Audit filters, ID trace, CSV export & soft-delete recovery
│   └── tests/                        # Async pytest integration test suite
├── frontend/
│   └── src/
│       ├── api/                      # Domain API clients (client, auth, projects, tickets)
│       ├── components/               # Shared shell, ticket detail drawer & dynamic modals
│       ├── context/                  # AuthProvider & permission hooks
│       ├── features/
│       │   ├── people/               # AddUserModal, EditUserAccessModal, AddTeamModal
│       │   ├── profile/              # ProfileHeaderCard, ProfileDetailsTab, SecurityPreferencesTab, RoleTeamsProjectsTab
│       │   ├── projects/             # ProjectHealthTab, ProjectTaxonomiesTab, ProjectPeopleTab, ProjectEmailRoutesTab
│       │   ├── settings/             # WorkflowStatusesTab, RolesMatrixTab, MailboxesTab, AuditAndEmailLogsTab
│       │   └── tickets/              # TicketSurveyCharts, TicketFilterBar, TicketTable, TicketBulkBar, MeetingNotesModal
│       ├── lib/                      # GSAP motion hooks & backwards-compatible api.ts barrel
│       └── pages/                    # Thin route pages composing domain features
├── md/
│   ├── developers/                   # Architecture, DB Schema, Tech Stack, DevOps, Governance, FRD & Security Report
│   └── clients/                      # Client User Guide, Project Flow, Target Audience & BRD
├── compose.yaml                      # PostgreSQL 16, Redis 7, Backend, Worker & Frontend stack
└── README.md
```
