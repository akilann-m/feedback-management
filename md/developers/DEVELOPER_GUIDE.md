# Developer Onboarding & Architecture Guide — Opsdesk v3.0

Welcome to **Opsdesk v3.0**. The codebase uses a **modular, feature-sliced layout** on both the FastAPI backend and React + TypeScript frontend so multiple engineers can ship changes in parallel with minimal Git merge conflicts.

---

## 1. Local Development Setup

### Prerequisites
- **Python 3.12 / 3.13** (`backend`)
- **Node.js 20+** & npm (`frontend`)
- **Docker Desktop** (PostgreSQL 16 on host port `5439`, Redis 7 on `6379`)

### Quick Local Commands
```powershell
# 1. Start PostgreSQL & Redis (or full stack)
docker compose up -d postgres redis

# 2. Backend API (run from backend/)
cd D:\project_management\backend
py -3.13 -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# 3. Frontend Dev Server (run from frontend/)
cd D:\project_management\frontend
npm ci
npm run dev
```

### Verification Commands (Run Before Pushing)
```powershell
# Frontend type-check, production build & oxlint
cd D:\project_management\frontend
npm run build
npm run lint

# Backend integration suite (uses isolated opsdesk_test DB — leaves live opsdesk DB untouched)
cd D:\project_management\backend
py -3.13 -m pytest tests -v
```

---

## 2. Parallel-Friendly Code Ownership Map

### Backend (`backend/app/modules/`)
Large routers are split into focused files with a barrel `router.py`:

| Module | File | Responsibility |
| :--- | :--- | :--- |
| **Auth** | `auth/schemas.py`, `helpers.py` | Request models, username uniqueness, auth cookies |
| | `auth/auth_router.py` | `/setup-status`, `/setup-admin`, `/register`, `/login` (email or User ID), `/refresh`, `/logout`, `/me` |
| | `auth/profile_router.py` | `/profile`, `/change-password`, `/preferences`, `/availability` |
| **Projects** | `projects/schemas.py`, `serializers.py` | Project payloads & JSON serialization |
| | `projects/projects_router.py` | Space/project CRUD, team attachment, hierarchical member assignment |
| | `projects/taxonomy_router.py` | Exclusive per-project modules & categories |
| | `projects/statuses_router.py` | Global & per-project workflow status flags |
| | `projects/schema_hub_router.py` | `/ticket-schema`, `/dashboards/business-support`, `/dashboards/developer-team` |
| **Tickets** | `tickets/schemas.py`, `serializers.py` | Payloads, perspective-scoped field filtering & email routing preview |
| | `tickets/analytics_export_router.py` | `/tickets/survey-charts` & `/tickets/export.xlsx` (must mount before `/{ticket_id}`) |
| | `tickets/tickets_router.py` | Sequential `serial_no` creation, sorted listing, detail, update & bulk triage |
| | `tickets/comments_meetings_router.py` | Scoped comments & project meeting notes |
| **Other Domains** | `rbac/router.py` | Dynamic roles, 30 permissions, user `granted_permissions` & teams |
| | `email_ingestion/router.py` | Inbound email webhook & thread matcher |
| | `email_notifications/router.py` | Per-project email routes, source mailboxes, delivery logs & retries |
| | `evidence_vault/router.py` | File upload magic-byte MIME validation, HMAC signed downloads |
| | `audit_logging/router.py` | Audit search, ID tracing, hash verification, CSV export & soft-delete recovery |

### Frontend (`frontend/src/`)
| Layer | Location | Rule for Contributors |
| :--- | :--- | :--- |
| **API Clients** | `src/api/{client,auth,projects,tickets}.ts` | Add domain endpoints/interfaces here; `src/lib/api.ts` re-exports them for backwards compatibility |
| **Feature Slices** | `src/features/people/` | `types.ts`, `AddUserModal.tsx`, `EditUserAccessModal.tsx`, `AddTeamModal.tsx` |
| | `src/features/profile/` | `constants.ts`, `ProfileHeaderCard.tsx`, `ProfileDetailsTab.tsx`, `SecurityPreferencesTab.tsx`, `RoleTeamsProjectsTab.tsx` |
| | `src/features/projects/` | `ProjectHealthTab.tsx`, `ProjectTaxonomiesTab.tsx`, `ProjectPeopleTab.tsx`, `ProjectEmailRoutesTab.tsx` |
| | `src/features/settings/` | `WorkflowStatusesTab.tsx`, `RolesMatrixTab.tsx`, `MailboxesTab.tsx`, `AuditAndEmailLogsTab.tsx` |
| | `src/features/tickets/` | `types.ts`, `TicketSurveyCharts.tsx`, `TicketFilterBar.tsx`, `TicketTable.tsx`, `TicketBulkBar.tsx`, `MeetingNotesModal.tsx` |
| **Pages** | `src/pages/*.tsx` | Keep pages as thin orchestrators wiring queries/state into feature components (e.g. `ProjectDetailPage.tsx`) |
| **Global Shell** | `src/components/{AppShell,DynamicTicketModal,TicketDetailDrawer}.tsx` | Shared app chrome, transparent Pravartak brand imports from `src/assets/` (`pravartak-logo.png`, `pravartak-logo-light.png`), and cross-route drawers |
| **Brand Assets** | `src/assets/`, `public/favicon.png`, root `assets/` | Vite-bundled logos in `src/assets/`, browser favicon in `public/favicon.png`, and source brand originals in `assets/` |

---

## 3. Guardrails & Coding Standards

1. **Zero AI Integration**: Never add automated triage/LLM classification; keep `ai_enabled: false` in `/api/v1/health`.
2. **Perspective Isolation**: Always filter `internal` projects, `internal_only` modules/categories, `bs_translated_brief`, and `bs_internal` / `dev_internal` comments out of client responses.
3. **Permission Checks**: Use `core/deps.py` helpers (`require_permission`, `can_user_view_project`, `assert_hierarchy_authority`) — remember `users.preferences["granted_permissions"]` merges with `role.permissions`.
4. **Lint Hygiene**: Avoid `setState` inside `useEffect` in new React components (initialize state via props + `key` instead) so `oxlint` stays at `0 errors`.
5. **FastAPI Route Ordering**: Static sub-paths like `/tickets/survey-charts` and `/tickets/export.xlsx` must always be included before dynamic `/tickets/{ticket_id}` routes.
6. **Documentation Sync**: Whenever changing schemas, routes, roles, or UI labels, update the corresponding files in `/md` and `README.md`.
