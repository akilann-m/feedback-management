# Technology Stack & Role Guide — Opsdesk v3.0

This document explains every technology used in **Opsdesk v3.0**, what role it plays in the platform, why it was chosen, and where it lives in the codebase.

---

## Quick Overview (One-Line Stack Summary)

- **Frontend**: React 19 + TypeScript + Vite + React Router + TanStack Query + GSAP + Recharts + Lucide Icons + Nginx
- **Backend**: Python 3.12+ + FastAPI + Uvicorn + Pydantic v2 + Async SQLAlchemy 2.0 + Alembic + ARQ
- **Data & Caching**: PostgreSQL 16 (`asyncpg`) + Redis 7 (`redis.asyncio`)
- **Security, Files & Exports**: Argon2-cffi + PyJWT (HTTP-only cookies) + Evidence Vault + ClamAV (optional) + OpenPyXL
- **Quality & Containers**: Oxlint + Pytest + HTTPX + Docker Compose

---

## 1. End-to-End Request Flow

```mermaid
flowchart LR
    User["User Browser"] -->|":5173"| Nginx["Nginx (frontend container)"]
    Nginx -->|"Static HTML/JS/CSS"| React["React 19 + TypeScript + GSAP + Recharts"]
    Nginx -->|"/api/v1/* proxy"| FastAPI["FastAPI + Uvicorn (:8000)"]
    FastAPI -->|"Async SQLAlchemy + asyncpg"| PG[("PostgreSQL 16<br/>21 Relational Tables")]
    FastAPI -->|"JWT Blacklist + Email Dedup"| Redis[("Redis 7<br/>In-Memory Store")]
    Worker["ARQ Worker Container"] -->|"Cron Jobs"| Redis
    Worker -->|"Auto-Close Updates"| PG
    FastAPI -->|"Uploads / Signed URLs"| Vault["Evidence Vault + Optional ClamAV"]
```

---

## 2. Frontend Technologies (`frontend/`)

| Technology | Spec (`package.json`) | Role in Opsdesk | Why We Use It | Where in Repo |
| :--- | :--- | :--- | :--- | :--- |
| **React** | `^19.2.8` | Component-based UI for all portals, modals, drawers, and dynamic ticket forms | Cleanly separates Admin, Business Support, Developer, and Client views using reusable feature components | `frontend/src/pages/`, `frontend/src/features/` |
| **TypeScript** | `~6.0.2` | Compile-time type checking (`tsc -b`) across API responses, permissions, and form state | Catches schema mismatches before runtime when multiple developers work in parallel | `frontend/src/api/`, `frontend/tsconfig.app.json` |
| **Vite** | `^8.3.0` | Dev server (`npm run dev`) with `/api` proxy and production asset bundler (`npm run build`) | Instant hot module updates in dev and content-hashed bundles (`dist/assets/*`, including logos) for production | `frontend/vite.config.ts`, `frontend/package.json` |
| **React Router** | `^7.18.8` | Client-side routing (`/admin`, `/support`, `/dev`, `/client`, `/feedback`, `/people`, `/settings`, `/profile`) | Instant tab/page switching without full reloads, plus role guards redirecting unauthorized portals | `frontend/src/App.tsx`, `frontend/src/components/AppShell.tsx` |
| **TanStack Query** | `^5.108.7` | API data fetching, caching (`staleTime: 10s`), and automatic cache invalidation | Keeps ticket lists, project cards, and stats in sync automatically after create, update, or delete actions | `frontend/src/App.tsx`, `frontend/src/pages/`, `frontend/src/features/` |
| **GSAP + `@gsap/react`** | `^3.15.1`, `^2.1.2` | GPU-composited staggered entrances, modal springs, slide-up bulk bars, row ripples, and tab transitions | Delivers smooth, fluid motion across the UI while honoring `prefers-reduced-motion` | `frontend/src/lib/motion.ts` |
| **Recharts** | `^3.11.3` | Renders interactive bar and pie charts inside **Survey Charts** | Visualizes filtered module, severity, and status distributions directly in the browser | `frontend/src/features/tickets/TicketSurveyCharts.tsx` |
| **Lucide React** | `^1.55.0` | Consistent UI icons across sidebar navigation, tables, sort indicators, and action buttons | Lightweight, tree-shakable vector icons matching the Warm Brown & Beige theme | `frontend/src/` |
| **Nginx** | `1.27-alpine` | Serves the compiled SPA and reverse-proxies `/api/*` requests to `backend:8000` inside Docker | Keeps frontend and backend under one origin (`:5173`) so `HttpOnly` cookies work without CORS friction | `frontend/nginx.conf`, `frontend/Dockerfile` |

---

## 3. Backend Technologies (`backend/`)

| Technology | Spec (`requirements.txt`) | Role in Opsdesk | Why We Use It | Where in Repo |
| :--- | :--- | :--- | :--- | :--- |
| **Python** | `3.12+` | Core backend language across API routers, models, services, and workers | Clean syntax, strong async ecosystem, and rich data/security library support | `backend/app/` |
| **FastAPI** | `>=0.115.0` | Asynchronous REST API framework serving `/api/v1/*` and OpenAPI Swagger docs (`/docs`) | High concurrency for non-blocking I/O, dependency injection (`get_db`, `require_permission`), and fast routing | `backend/app/main.py`, `backend/app/modules/*/router.py` |
| **Uvicorn** | `>=0.34.0` (`[standard]`) | Production ASGI server running FastAPI with `uvloop` | Handles concurrent async HTTP connections efficiently under multi-user load | `backend/Dockerfile` |
| **Pydantic v2 + Settings** | `>=2.10.0`, `>=2.7.0` | Request payload validation and typed `.env` configuration loading (`email-validator` for emails) | Automatically rejects malformed payloads with clear HTTP 422 errors and centralizes environment config | `backend/app/core/config.py`, `backend/app/modules/*/schemas.py` |
| **SQLAlchemy Async** | `>=2.0.36` (`[asyncio]`) | Async ORM mapping Python classes to **21** relational tables | Type-safe queries, relationship loading, `pool_pre_ping=True` connection reliability, and strict FK rules | `backend/app/db/session.py`, `backend/app/models/` |
| **`asyncpg` / `psycopg2-binary`** | `>=0.30.0` / `>=2.9.10` | High-speed PostgreSQL drivers (async runtime driver + sync migration helper) | `asyncpg` delivers fast non-blocking database queries for FastAPI and ARQ | `backend/app/core/config.py`, `backend/app/db/session.py` |
| **Alembic** | `>=1.14.0` | Database schema migration runner executed at container startup (`alembic upgrade head`) | Safely tracks and applies schema changes across deployments | `backend/alembic/`, `backend/Dockerfile` |
| **ARQ** | `>=0.26.1` | Async Redis-backed background worker running scheduled cron tasks every 15 minutes | Runs background auto-close transitions (`Released -> Closed @ 72h`) outside web request threads | `backend/app/worker.py`, `compose.yaml` |

---

## 4. Data Stores & Why Both PostgreSQL and Redis Are Used

| Store | Image / Driver | Role in Opsdesk | Why We Need It |
| :--- | :--- | :--- | :--- |
| **PostgreSQL 16** | `postgres:16-alpine` | **Permanent source of truth** across 21 tables (users, 6+ dynamic roles, 30 permissions, projects, exclusive modules/categories, tickets, comments, attachments, email logs, audit chain) | Enforces ACID transactions, foreign-key space isolation (`internal` vs `external`), server-side sorting/filtering, and `JSONB` flexibility (`preferences.granted_permissions`, `custom_fields`) |
| **Redis 7** | `redis:7-alpine` | **Fast in-memory state with auto-expiry (TTL)** for:<br/>1. `revoked_jti:{jti}` — instant logout token blacklisting<br/>2. `email_dedup:{hash}` — 60s inbound email webhook deduplication<br/>3. `arq:*` — background cron job scheduling | Avoids hitting PostgreSQL on every request just to check logged-out JWTs or temporary webhook locks, and coordinates the ARQ worker queue cleanly |

---

## 5. Security, File Handling & Reporting Tools

| Technology | Role in Opsdesk | Where in Repo |
| :--- | :--- | :--- |
| **Argon2-cffi** (`>=23.1.0`) | Hashes passwords using **Argon2id** (memory-hard, resistant to GPU/ASIC cracking) | `backend/app/core/security.py` |
| **PyJWT** (`>=2.10.0`) | Signs and verifies `HS256` `access_token` (`60m`) and `refresh_token` (`7d`) stored in `HttpOnly` cookies | `backend/app/core/security.py`, `backend/app/modules/auth/` |
| **Evidence Vault + ClamAV** | Rejects dangerous executable MIME types/extensions (`50 MB` max), optionally scans streams via ClamAV (`:3310`), stores files privately in `vault_data`, and issues short-lived HMAC signed download URLs | `backend/app/modules/evidence_vault/router.py`, `compose.yaml` |
| **OpenPyXL** (`>=3.1.5`) | Exports filtered ticket trackers into styled Excel (`.xlsx`) sheets honoring client-safe columns | `backend/app/modules/tickets/analytics_export_router.py` |
| **Python `smtplib` / Webhook Dispatcher** | Sends notifications (`smtp`, `gmail`, `office365`, `sendgrid`, `console`, `mock`) and parses inbound email replies with quoted-chain scrubbing | `backend/app/services/email_service.py`, `backend/app/modules/email_ingestion/router.py` |

---

## 6. Testing, Linting & Deployment

| Tool | Role in Opsdesk | Command |
| :--- | :--- | :--- |
| **Oxlint** (`^1.81.0`) | Fast Rust-based static linter checking React hooks, unused vars, and TypeScript rules | `cd frontend && npm run lint` |
| **Pytest + pytest-asyncio + HTTPX** | Runs async end-to-end API integration tests (`14` test cases) against an isolated `opsdesk_test` DB | `cd backend && pytest tests -v` |
| **Docker Compose** | Orchestrates `postgres`, `redis`, `backend`, `worker`, `frontend`, and optional `--profile security` (`clamav`) consistently across dev, LAN, and cloud VMs | `docker compose up -d --build` |
