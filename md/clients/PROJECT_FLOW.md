# Operational Workflows — Opsdesk v3.0

Opsdesk is designed around how real software delivery teams work: **Clients** report observations or pain points, **Business Support** translates those needs and tracks project health, **Developer Teams** fix issues and attach resolution proof, and **Admins** manage access and per-project structures.

Everything in the platform is **100% manual and transparent**—there is no AI auto-triage or hidden prioritization.

---

## 1. End-to-End Platform Overview

```mermaid
flowchart TD
    Boot["1. System Setup<br/>First user creates Super Admin"] --> Space["2. Spaces & Projects<br/>Create External (Client) or Internal (Team) projects"]
    Space --> Tax["3. Exclusive Setup<br/>Configure project Modules, Categories & Email Routes"]
    Tax --> Assign["4. Teams & Permissions<br/>Assign Dev Teams, Clients & dynamic Space access"]
    Assign --> Raise["5. Manual Ticket Creation<br/>Raised inside the Project Workspace or via Email Webhook"]
    Raise --> Triage["6. Business Support Triage<br/>Write Technical Brief + Assign Owner & Deadline"]
    Triage --> Dev["7. Developer Work<br/>Investigate, upload Evidence Vault proof & update Status"]
    Dev --> Release["8. Client Publishing<br/>Publish curated status note & mark Released"]
    Release --> Audit["9. Audit Trail & Auto-Close<br/>Immutable logs + ARQ worker closes Released tickets after 72h"]
```

---

## 2. Role-by-Role Walkthroughs

### A. Admin & Super Admin Flow
Admins control workspace structure, project boundaries, team assignments, and role governance.

1. **Bootstrap & Login:** On an empty database, the first visitor registers the initial **Super Admin** (`hierarchy_rank = 100`). Returning admins sign in using either their **Work Email** or **User ID** (`username`).
2. **Create Projects (`Projects` -> `/admin`):** Admins create **External** projects (client-facing products like `CAG_v2`) or **Internal** projects (internal engineering initiatives like `DSA_v1`), defining a short code (`CAG`) and initial modules/categories.
3. **Configure Project Workspace (`/projects/:projectSlug`):** Clicking any project card opens its workspace directly on the same page with five tabs:
   - **Tickets:** View, sort, filter, export (`.xlsx`), or raise tickets scoped strictly to that project (without a redundant global raise button).
   - **Project Health:** Inspect open, blocked, and unassigned counts alongside recent meeting notes.
   - **Modules & Categories:** Add or remove modules and categories unique to that project, choosing whether clients can see them (`Client + Dev` vs. `Internal Only`).
   - **People & Teams:** Add/remove Developer or Support teams and individual users. An admin can also give a user a project-specific role override (for example, making a Senior Dev the Lead on one project).
   - **Email Alerts:** Bind module-specific `Leader`, `To`, and `CC` notification lists.
4. **Govern Staff & Permissions (`People & Teams` -> `/people`, `Settings` -> `/settings`):** Approve newly self-registered developers or support staff, configure reporting chains (`reports_to`), create custom roles, or grant individual staff extra cross-space visibility (`project:view_internal`, `project:view_external`, or `project:view_all`).

---

### B. Client Stakeholder Flow
Clients get a focused, clutter-free portal showing only the External projects assigned to them.

1. **Sign Up & Sign In (`/login`):** Clients can self-register (`is_active = true` immediately) or log in with credentials created by an Admin. They have zero visibility into projects until an Admin assigns them to an External project.
2. **Isolated Dashboard (`/client`):** Clients only see their assigned External projects. Internal projects, team rosters, developer names, and even `"Internal" / "External"` space labels are hidden.
3. **Raise Feedback (`+ Raise Feedback` or inside `/projects/:projectSlug`):**
   - The modal locks onto the chosen project and fetches only client-visible (`visibility = all`) modules and categories from PostgreSQL.
   - Sequential ticket numbers (`Sl No`) start at `1` per project.
4. **Track Progress (`My Feedback` -> `/feedback`):**
   - Internal statuses like *Fixing in Progress* appear to clients under friendly labels (e.g., *In Progress*).
   - Clients only see `client_public` comments and the curated **Client Status Note** published by Business Support, never internal engineering discussions.
   - Clients can sort columns ascending/descending and download filtered Excel reports.

---

### C. Business Support / Delivery Coordinator Flow
Business Support acts as the communication bridge between non-technical clients and engineering teams.

1. **Monitor Cross-Project Pulse (`/support` & `/projects/:projectSlug`):** See open tickets, blockers, and items waiting for translation (`Needs Brief`) across projects. Update the project's `status` (`active`, `at_risk`, `on_hold`, `completed`) and publish a concise client-facing health summary.
2. **Translate & Route Tickets:** Open a client-submitted ticket and write a clear **BS Translated Brief** explaining the technical impact to developers without exposing internal notes back to the client.
3. **Set Ownership & Deadlines:** Assign an **Action Owner** (developer or lead), attach target teams, and set a deadline date.
4. **Publish Client Updates:** Once developers finish testing, write a curated **Client Status Note** and move the status to `Released`.

---

### D. Developer Team Flow
Developers focus on technical execution, internal collaboration, and documented fixes.

1. **Workspace View (`/dev`):** Displays every project assigned to the developer (or their team), plus any spaces granted dynamically by an Admin, alongside a direct list of tickets assigned to them.
2. **Project Queue (`/projects/:projectSlug`):** Developers open a project to view full technical details—including `internal_only` infrastructure modules, internal categories, and Business Support translation briefs.
3. **Work & Resolve Tickets:**
   - Move tickets through technical states (*Fixing in Progress*, *Testing in progress*, etc.) or flag blockers so leads and Business Support see them immediately.
   - Post `dev_internal` comments (invisible to clients) to discuss root causes or ask peers for input.
   - Upload screenshots, logs, or verification artifacts to the **Evidence Vault**, which validates file types and serves time-limited signed URLs.

---

## 3. Ticket Lifecycle & Perspective Rules

```mermaid
sequenceDiagram
    autonumber
    participant C as Client Stakeholder
    participant BS as Business Support
    participant D as Developer Team
    participant API as FastAPI + ARQ Worker

    C->>API: Submit Ticket (Client-visible Project & Module)
    API-->>BS: Audit Log + Outbound Module Alert Email (To / CC)
    BS->>API: Write Technical Brief, Set Deadline & Assign Owner
    Note over BS,D: BS Brief & internal notes remain hidden from Clients
    D->>API: Update Status -> Fixing in Progress / Testing
    D->>API: Upload Fix Evidence (Evidence Vault)
    BS->>API: Publish Client Status Note & Move Status -> Released
    API-->>C: Client sees Friendly Status Label ("Released") & Note
    Note over API: ARQ Worker auto-closes Released tickets after 72h
```

### Visibility Matrix by Role Archetype

| Archetype | Visible Projects | Visible Modules & Categories | Visible Comments | Key Capabilities |
| :--- | :--- | :--- | :--- | :--- |
| **Client** | Assigned `external` projects only | `all` (public) only | `client_public` only | Raise feedback, view sanitized status updates, export `.xlsx`; space tags hidden |
| **Developer** | Assigned projects + any Super Admin space grants | `all` + `internal_only` | `client_public` + `dev_internal` | Update dev status, flag blockers, log technical notes, upload evidence |
| **Business Support** | All `internal` + `external` projects | `all` + `internal_only` | All visibilities | Write translation briefs, assign owners/deadlines, manage health summaries |
| **Admin / Super Admin** | All `internal` + `external` projects | Full add/edit/delete | All visibilities | Manage spaces, projects, taxonomies, dynamic roles, teams & audit recovery |

---

## 4. Workflow Status Rules

Workflow statuses stored in PostgreSQL enforce consistent validation rules at the API level:

- **`requires_deadline`:** Blocks saving a status transition unless a target `deadline_date` is provided.
- **`requires_remarks`:** Requires an explanation note when resolving, blocking, or closing as *Duplicate* / *Not in Scope*.
- **`is_closed`:** Moves tickets out of active Open counts into Closed metrics.
- **`is_aging`:** Controls whether open-duration timers continue ticking while waiting on external clarification.
- **`client_label`:** Displays clear non-technical labels to clients (e.g., mapping *Fixing in Progress* -> *In Progress*).
- **`auto_close_hours`:** Enables the background ARQ worker to move untouched `Released` tickets to `Closed` automatically after the configured window (e.g., 72 hours).
- **SLA Timers & Breach Alerts:** Admins can configure `Critical / High / Medium / Low` SLA durations per project and attach an **SLA** timer directly inside the Raise Ticket modal or Ticket Detail Drawer. Live countdown badges run in staff views, and if an open ticket is not closed before `sla_due_at`, red **`BREACHED`** alerts appear across Developer and Admin workspaces (`GET /tickets/sla-alerts`), remaining hidden from Client portals.

---

## 5. Self-Service Profile & Inbound Email

- **Profile Management (`/profile`):** Any user can click their footer profile card to update availability (`Available`, `On Break`, `Offline`, `On Leave`), User ID, job title, shift, phone, backup assignee, Light/Espresso Dark theme preference, and password.
- **Inbound Email Ingestion (`POST /webhooks/email/inbound`):** Support replies sent to module subaddresses (`support+<token>@domain`) strip quoted reply history, attach clean replies to existing ticket threads, and use Redis 60-second deduplication so retried webhook deliveries never create duplicate tickets.
