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
    Client["Client Portal<br/>(External Projects Only)"] -->|Submit Feedback| BS["Business Support Hub<br/>(Translate + Route + Health)"]
    Dev["Developer Workspace<br/>(Assigned Internal & External)"] <-->|Manual Status + Brief| BS
    Admin["Projects & People<br/>(Spaces + Dynamic RBAC)"] -->|Configure & Assign| BS
    BS --> API["FastAPI + PostgreSQL 16 + Redis 7"]
    Dev --> API
    Client --> API
    API -->|Auto-Close Cron| ARQ["ARQ Worker"]
    API -->|Signed URLs + ClamAV| Vault["Evidence Vault"]
```

---

## Role-Scoped Portals

| Role Archetype | Dedicated Route | Primary Capabilities | Isolation & Guardrails |
| :--- | :--- | :--- | :--- |
| **Admin / Super Admin** | `/admin`, `/people`, `/settings` | Create Internal/External projects, configure per-project modules/categories/alerts via unified **Manage** modal, approve pending staff registrations, define dynamic roles & reporting hierarchy | Hierarchy rank enforcement (`1–100`); full audit & recovery access |
| **Business Support** | `/support`, `/admin`, `/feedback` | Monitor live open/blocked/closed health across all projects & dev teams, write **BS Translated Briefs**, set deadlines/owners, curate client updates | Cross-space visibility; keeps internal engineering briefs hidden from clients |
| **Developer Teams** | `/dev`, `/feedback` | View assigned Internal & External projects, track personal ticket queue, post internal engineering notes, raise blockers, upload resolution proof | Scoped strictly to assigned projects & teams |
| **Client Stakeholders** | `/client`, `/feedback` | Self-register with instant portal access, submit observations on project-specific modules, track simplified status labels, export Excel (`.xlsx`) | Blocked from `internal` spaces, `internal_only` modules, and internal comments |
| **All Users** | `/profile` | Open Profile in-app or in a new tab, configure **Availability** (`Available`, `On Break`, `Offline`, `On Leave`), edit shift/contact/backup info, change password | Click-to-cycle removed from sidebar footer to prevent accidental status flips |

---

## Key Capabilities

- **Multi-Space Project Isolation**: Hard boundary between `internal` team projects and `external` client engagements.
- **Per-Project Dynamic Taxonomies**: Every project has its own modules, categories, default severities, visibility scopes (`all` / `internal_only`), and module-level `To`/`CC` email routes.
- **100% Manual Bug & Feedback Tracking**: Deterministic workflow statuses (`requires_deadline`, `requires_remarks`, `client_label`, and `auto_close_hours`) with **zero AI inference** (`ai_enabled: false`).
- **Evidence Vault & Inbound Email**: Private file storage with MIME validation, signed download tokens, optional ClamAV scanning, Redis-deduplicated email webhooks, and outbound delivery retries.
- **Audit Trail & Soft-Delete Recovery**: Searchable, trace-by-ID activity logs, CSV export, and one-click ticket recovery.
- **Warm Brown & Beige UI**: Clean, distraction-free Warm Beige (`#F5EFE6`) and Espresso Brown (`#2C1E16`) interface with Espresso Dark mode and smooth GSAP motion.

---

## Documentation Hub (`/md`)

| Document | Description | Link |
| :--- | :--- | :--- |
| **Project Flow** | End-to-end onboarding, ticket lifecycle, status flags, and email ingestion sequence | [md/PROJECT_FLOW.md](md/PROJECT_FLOW.md) |
| **System Architecture** | Stack breakdown, Docker topology, FastAPI modules, ER diagram, and security model | [md/ARCHITECTURE.md](md/ARCHITECTURE.md) |
| **Target Audience** | Internal/External spaces, stakeholder personas, and dynamic role hierarchy matrix | [md/TARGET_AUDIENCE.md](md/TARGET_AUDIENCE.md) |
| **BRD** | Business objectives, problem statement, scope boundaries, and governance constraints | [md/BRD.md](md/BRD.md) |
| **FRD** | Detailed functional specifications (`FR-1` through `FR-6`) across all modules | [md/FRD.md](md/FRD.md) |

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

## Repository Layout

```text
.
├── backend/                # FastAPI async API, Alembic migrations, ARQ worker & pytest suite
├── frontend/               # React 19 + TypeScript + Vite SPA + Nginx reverse proxy
├── md/                     # Project Flow, Architecture, Target Audience, BRD & FRD docs
├── compose.yaml            # PostgreSQL 16, Redis 7, Backend, Worker, Frontend & ClamAV profile
└── README.md
```
