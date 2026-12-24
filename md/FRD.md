# Functional Requirements Document (FRD) — Opsdesk v3.0

## 1. Authentication, Registration & Profile (FR-1)

| Req ID | Feature | Functional Specification |
| :--- | :--- | :--- |
| **FR-1.1** | First-Time Workspace Setup | When `GET /api/v1/auth/setup-status` returns `needs_setup: true`, the UI displays a one-time Super Admin setup flow (`POST /auth/setup-admin`), issuing HTTP-only auth cookies on completion. |
| **FR-1.2** | Public Self-Registration | `POST /auth/register` supports **Client** (`is_active = true`, instant sign-in with zero projects until assigned) and **Developer / Business Support** (`is_active = false`, queued in Admin approval banner), with optional User ID (`username`). |
| **FR-1.3** | Dual-Identifier Login & Revocation | `POST /auth/login` accepts either **Work Email** or **User ID** (`username`) and issues HTTP-only JWT access/refresh cookies; `/auth/refresh` rotates tokens and `POST /auth/logout` revokes `jti` tokens in Redis. |
| **FR-1.4** | Self-Service Profile Page (`/profile`) | Clicking the sidebar user footer opens `/profile`. Users update availability (`available`, `on_break`, `offline`, `on_leave`), name, job title, phone, timezone, shift, backup assignee, status note, notification toggles (`PATCH /auth/profile`), Light/Dark theme preference (`PATCH /auth/preferences`), and password (`POST /auth/change-password`). |

---

## 2. Dynamic RBAC, Hierarchy & Teams (FR-2)

| Req ID | Feature | Functional Specification |
| :--- | :--- | :--- |
| **FR-2.1** | Granular Permission Matrix | System maintains `30` permission keys across roles, users, projects, space visibility (`project:view_all`, `project:view_internal`, `project:view_external`), tickets, comms, audit, and analytics (`GET /rbac/permissions`). |
| **FR-2.2** | Dynamic Roles & Direct User Grants | Super Admin creates/updates/deletes custom roles (`POST/PATCH/DELETE /rbac/roles`) binding custom `name`, `slug`, `dashboard_archetype`, `ticket_form_mode`, `hierarchy_rank`, and permission subset — and can grant per-user `granted_permissions` overrides or delete users (`DELETE /rbac/users/{id}`) via **People & Teams**. |
| **FR-2.3** | Hierarchy Authority | User creation, updates, deletions, approvals, and project assignment enforce `assert_hierarchy_authority`, preventing lower-ranked users from managing peers/superiors. |
| **FR-2.4** | Teams & Rosters | Admins create, update, and delete teams (`POST /rbac/teams`, `PUT /rbac/teams/{id}/members`, `DELETE /rbac/teams/{id}`). |

---

## 3. Multi-Space Projects & Exclusive Taxonomies (FR-3)

| Req ID | Feature | Functional Specification |
| :--- | :--- | :--- |
| **FR-3.1** | Internal & External Spaces | Projects declare `space_type` (`internal` or `external`), optional `client_org_name`, `code`, `status`, and `health_summary` (`POST/PATCH/DELETE /projects`). Space visibility is enforced dynamically (`project:view_internal`, `project:view_external`, `project:view_all`) and hidden from Client UI. |
| **FR-3.2** | Scoped Project Assignments | Projects add/remove teams (`POST /projects/{id}/teams`, `DELETE /projects/{id}/teams/{team_id}`) and individual users with optional `project_role_id` override (`POST/DELETE /projects/{id}/members`). Clients are rejected (`400`) on internal projects. |
| **FR-3.3** | Exclusive Modules & Categories | Each project maintains isolated `project_modules` and `project_categories` with full create/edit/delete CRUD (`DELETE /projects/{id}/modules/{mid}`, `DELETE /projects/{id}/categories/{cid}`), `visibility` (`all` or `internal_only`), default team/assignee, and default severity. |
| **FR-3.4** | Dynamic Ticket Form Schema | `GET /projects/{id}/ticket-schema` returns only the project's active modules, categories, valid workflow statuses, assignable staff/teams, and role-appropriate `form_mode`, filtering out `internal_only` items for clients. |

---

## 4. Manual Ticketing & Status Engine (FR-4)

| Req ID | Feature | Functional Specification |
| :--- | :--- | :--- |
| **FR-4.1** | Multi-Perspective Ticket Creation & Sorting | `POST /tickets` creates sequential tickets starting at `serial_no = 1` per project (`<CODE>-<TOKEN>`), capturing `source`, `raised_by_perspective`, and `is_client_visible` (forced `true` for clients). `GET /tickets` supports server-side `sort_by` and `sort_dir` (`asc`/`desc`). |
| **FR-4.2** | Triage, Translation & Bulk Actions | `PATCH /tickets/{id}` and `POST /tickets/bulk-update` allow staff to update `bs_translated_brief`, `remarks`, `client_status_note`, `action_owner_id`, `assigned_team_id`, `deadline_date`, `is_blocked`, and `blocker_reason`. |
| **FR-4.3** | Deterministic Status Enforcement | Custom `workflow_statuses` (`POST/PATCH/DELETE /statuses`) enforce `requires_deadline` and `requires_remarks` before saving transitions, guard against deleting statuses referenced by tickets, and substitute `client_label` and `client_status_note` for clients. |
| **FR-4.4** | Scoped Comment Threads | `POST/DELETE /tickets/{id}/comments` supports `client_public`, `bs_internal`, and `dev_internal` visibilities; client endpoints strip non-public comments. |
| **FR-4.5** | Background Auto-Close Cron | ARQ worker periodically evaluates `auto_close_hours` (e.g., `Released -> Closed @ 72h`), transitions matching tickets, writes an `ARQ Automation` audit record, and dispatches status emails. |
| **FR-4.6** | Configurable SLA Timers & Breach Alerts | Admins configure per-severity SLA timers (`critical`, `high`, `medium`, `low`) per project and toggle an **SLA** timer when raising or triaging tickets (`sla_minutes`, `sla_due_at`). Unclosed tickets whose timer expires render red **`BREACHED`** alerts (`GET /tickets/sla-alerts`) for developers and admins (hidden from clients). |

---

## 5. Business Support Hub, Analytics & Meetings (FR-5)

| Req ID | Feature | Functional Specification |
| :--- | :--- | :--- |
| **FR-5.1** | Business Support Dashboard | `GET /dashboards/business-support` aggregates internal vs. external project counts, per-project open/blocked/closed stats, and developer/BS staff availability & active ticket counts. |
| **FR-5.2** | Survey Charts & Excel Export | `GET /tickets/survey-charts` drives Recharts module/status/severity breakdowns; `GET /tickets/export.xlsx` generates styled OpenPyXL workbooks honoring filters and client-safe columns. |
| **FR-5.3** | Project Meeting Notes | Staff create and delete structured meeting minutes (`POST/DELETE /projects/{id}/meeting-notes`) linked to affected ticket IDs via `meeting_note_tickets`. |

---

## 6. Email Routing, Evidence Vault & Audit Recovery (FR-6)

| Req ID | Feature | Functional Specification |
| :--- | :--- | :--- |
| **FR-6.1** | Module Email Routing & Logs | Per-project `email_routes` (`PUT/DELETE /projects/{id}/email-routes`) store module `leader_name`, `to_emails`, `cc_emails`, and trigger toggles; source mailboxes support create/delete (`POST/DELETE /notifications/mailboxes`); all sends log to `email_delivery_logs` with manual retry (`POST /notifications/email-logs/{id}/retry`). |
| **FR-6.2** | Inbound Email Webhook | `POST /webhooks/email/inbound` deduplicates payloads in Redis (`60s`), resolves project/thread, strips quoted email history, and creates tickets/comments. |
| **FR-6.3** | Evidence Vault | `POST /evidence/upload` validates magic-byte MIME/size (`50 MB` max), rejects disguised executables, stores binaries in private storage, and serves files via HMAC-signed URLs (`GET /evidence/{id}/download-url`). |
| **FR-6.4** | Audit Trail & Soft-Delete Recovery | `GET /audit-logs` supports ID tracing (`e.g. 1, 2`), action/module/date filtering, CSV export (`/audit-logs/export.csv`), integrity check (`/audit-logs/verify`), and ticket restore (`POST /audit-logs/recover/{ticket_id}`). |
