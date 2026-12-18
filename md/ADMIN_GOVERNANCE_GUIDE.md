# Admin, Super Admin & Manager Governance Guide — Opsdesk v3.0

This guide is for **Super Admins**, **Platform Admins**, and **Engineering/Delivery Managers** configuring spaces, projects, dynamic taxonomies, user hierarchies, and audit compliance.

---

## 1. Space Governance: Internal vs. External

Opsdesk enforces a strict boundary between two project spaces:
- **External Space (`external`)**: Client-facing products (e.g., `CAG_v2`). Clients can only be assigned to External projects, and the Client UI suppresses internal/external space labels.
- **Internal Space (`internal`)**: Engineering, R&D, DSA, or QA initiatives (e.g., `DSA_v1`). Strictly inaccessible to `client` accounts (rejected by API with HTTP `400`).

---

## 2. Creating & Configuring Projects (**Projects** `/admin`)

1. Click **+ New Project** to create an Internal or External project with a unique `code` (e.g., `CAG`, `DSA`), `name`, and optional `client_org_name` — or click the **Trash / Delete** button on any project card (`DELETE /projects/{id}`) to remove a project permanently.
2. Click **Manage** on any project card (`ProjectManageModal`) to configure:
   - **Modules & Categories**: Add or delete project-exclusive modules and categories with custom `visibility` (`all` vs. `internal_only`), default team/assignee, and default severity (deleting a module/category keeps historical tickets intact by clearing only the reference).
   - **People & Teams**: Add or remove Dev/BS teams and individual users directly with live modal updates. Assign per-project role overrides (`project_role_id`) when someone acts as a Lead on one project and a contributor on another.
   - **Email Alerts (`email_routing_rules`)**: Add, update, or delete module-specific `Leader`, `To`, and `CC` email alert rules.

---

## 3. Dynamic RBAC, Hierarchy & Direct Access Overrides (**People & Teams** & **Settings**)

### Approving Registrations, Users & Teams (`/people`)
- New self-registered **Developers** and **Business Support** users enter a **Pending Staff Registrations** queue (`is_active = false`). Review and click **Approve & Activate** before they can sign in.
- Create users with both **Work Email** and an optional **User ID** (`username`), update access overrides, deactivate/activate, or **Delete** non-Super-Admin accounts (`DELETE /rbac/users/{id}`).
- Create or **Delete** multi-discipline teams (`DELETE /rbac/teams/{id}`) under the **Teams** tab.
- Set `seniority` (`lead`, `senior`, `junior`, `na`) and `reports_to` chains.

### Hierarchy Rank Guardrail (`1–100`)
- Every role carries a `hierarchy_rank` (`Super Admin = 100`, `Admin = 80`, `Business Support = 60`, `Lead Dev = 40`, `Junior Dev = 20`, `Client = 10`).
- Managers cannot create, modify, deactivate, or assign permissions to users or roles with rank **>=** their own unless they hold `super_admin` (`100`).

### Granting Internal / External Space Access Dynamically
Super Admins control visibility at **two levels**:
1. **Role Matrix (`Settings -> Roles & Permissions`)**: Create custom roles or click **Edit Matrix** to toggle any of the **30** permission keys — including:
   - `project:view_all` — view both Internal and External projects without explicit membership.
   - `project:view_internal` — view all Internal Space projects.
   - `project:view_external` — view all External Space projects.
2. **Per-User Access Overrides (`People & Teams -> Access`)**: Grant or revoke individual permission keys directly on a user (`users.preferences.granted_permissions`), such as granting a trusted developer `project:view_internal` or `project:view_external` without changing everyone else in their role.

---

## 4. Workflow Statuses, Mailboxes & Audit Recovery (**Settings** `/settings`)

- **Workflow Statuses**: Create or delete workflow statuses (`DELETE /statuses/{id}` blocks deletion if active tickets reference it), configuring `client_label` mappings, `is_closed`, `is_aging`, `requires_remarks`, `requires_deadline`, and `auto_close_hours` (e.g., `Released -> Closed` after `72h` via the ARQ worker).
- **Roles & Permissions**: Create, edit, or delete custom roles (`DELETE /rbac/roles/{id}` protects system preset roles and in-use roles).
- **Source Mailboxes**: Add or delete inbound Gmail OAuth, Microsoft 365, or webhook mailboxes (`DELETE /notifications/mailboxes/{id}`).
- **Audit & Email Logs**:
  - Inspect recent audit events with tamper-evident `chain_hash` integrity checks (`/audit-logs/verify`), trace selected ticket serial numbers, export CSV reports, and **Recover** soft-deleted tickets with one click.
  - Monitor outbound/inbound email delivery statuses and retry failed notifications.
