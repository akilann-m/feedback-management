# UI/UX Plan & Design System Specification

**Document Version:** 1.0.0  
**Status:** Design System & Screen Layouts Specification  
**Design Reference:** Opsdesk v2.4 ("Quiet Craft" Design Tokens)  
**Parent Document:** [PROJECT_OVERVIEW.md](file:///c:/Users/SEC/Desktop/project_management/PROJECT_OVERVIEW.md)  
**Confidentiality Level:** Highly Confidential / Enterprise Internal  

---

## 1. Visual Reference & Design Philosophy

The UI for **Opsdesk** directly embodies the "Quiet Craft" enterprise design system extracted from the project reference designs (`Opsdesk v2.4`). 

The interface prioritizes **calm utility, intellectual clarity, high information density, and ergonomic scanning** over decorative visual spectacle. It is specifically designed for enterprise support engineers and operations leads who work within the tool for 8+ hours a day.

### Core Design Rules
* **Dark Navy / Slate Sidebar:** A grounded `#111827` or dark slate navigation sidebar featuring a clean brand badge (`Opsdesk • v2.4`), intuitive line icons, unread notification counts, and an active profile card.
* **Porcelain & Crisp White Main Canvas:** The primary workspace uses `#f9f9f8` (warm bone/porcelain) for background surfaces and `#ffffff` (crisp white) for active cards and data tables.
* **Controlled Blue Accent:** Primary action buttons, active navigation indicators, and key operational signals use `#0051d5` (corporate blue).
* **Restrained Semantic Palette:** Priority indicators and status pills use muted, high-contrast semantic tones:
  * **Critical / Urgent:** `#ba1a1a` badge with light rose tint `#fef2f2`
  * **High:** `#d97706` badge with warm amber tint `#fffbeb`
  * **Medium / Normal:** `#4b5563` badge with soft slate tint `#f3f4f6`
  * **Low:** `#6b7280` neutral tint
  * **In Progress / Active:** `#0051d5` with light blue tint `#eff6ff`
  * **Resolved / Verified:** `#16a34a` with light emerald tint `#f0fdf4`
* **Hairline Borders & Subtle Shadows:** Structural dividers use 1px solid `#e5e7eb` (`#e2e2e2`), eliminating high-contrast visual clutter and eye strain. Shadows are strictly confined to modest soft elevations (`shadow-sm`, `shadow-md` on hover).
* **Typographic Hierarchy:** **Inter** for clean display and body text; **JetBrains Mono** for ticket IDs (`#TCK-00142`), IP addresses, timestamps, and SLA countdowns.

---

## 2. Design Tokens & Color Palette

```
/* Quiet Craft Core Design Tokens */
:root {
  /* Canvas & Containers */
  --bg-canvas: #f9f9f8;
  --bg-card: #ffffff;
  --bg-card-subtle: #f3f4f3;
  --bg-sidebar: #0f172a;        /* Dark Navy Sidebar */
  --bg-sidebar-hover: #1e293b;
  --bg-sidebar-active: #334155;

  /* Text & Contrast */
  --text-main: #1a1c1c;         /* Dense carbon ink */
  --text-muted: #47464b;        /* Charcoal body variant */
  --text-subtle: #77767b;       /* Muted labels & timestamps */
  --text-on-dark: #f8fafc;

  /* Brand & Accents */
  --primary-accent: #0051d5;     /* Corporate Action Blue */
  --primary-hover: #0041ab;
  --border-subtle: #e5e7eb;      /* Hairline dividers */
  --border-focus: #0051d5;

  /* Semantic Alerts */
  --badge-urgent-bg: #fee2e2;
  --badge-urgent-text: #991b1b;
  --badge-urgent-dot: #ef4444;

  --badge-high-bg: #fef3c7;
  --badge-high-text: #92400e;
  --badge-high-dot: #f59e0b;

  --badge-normal-bg: #f3f4f6;
  --badge-normal-text: #374151;
  --badge-normal-dot: #6b7280;

  --badge-resolved-bg: #dcfce7;
  --badge-resolved-text: #166534;
  --badge-resolved-dot: #22c55e;
}
```

---

## 3. Global Navigation & Application Shell

The application shell provides global continuity across all pages:

```
+---------------------------------------------------------------------------------------------------------+
| Opsdesk • v2.4   | [Q Search tickets, emails, logs... ⌘K]  [• Confidential • Zero Trust]  [🔔] [+ New Ticket] [AM] |
+------------------+--------------------------------------------------------------------------------------+
| [📊 Overview]    |                                                                                      |
| [✉️ Inbox    12] |  Breadcrumbs: CUSTOMER SUPPORT / THURSDAY, OCT 24                                     |
| [🎫 Tickets]     |  Page Title & Primary Contextual Actions                                             |
| [👥 Team & Shifts] |                                                                                      |
| [🛡️ Audit Log]   |  Main Page Canvas (Clean Cards, Data Tables, Contextual Rails)                       |
| [⚙️ Settings]    |                                                                                      |
|                  |                                                                                      |
| ---------------- |                                                                                      |
| [👤 Alex Mercer] |                                                                                      |
|    Ops Lead  ⚙️  |                                                                                      |
+------------------+--------------------------------------------------------------------------------------+
```

### Main Navigation Items
1. **Overview:** Dashboard metrics, urgent tickets, team workload, and system health status.
2. **Inbox:** Three-pane triage for inbound client emails, conversation threads, and ticket linking.
3. **Tickets:** Primary ticket grid with real-time SLA due countdowns, quick filters, and search.
4. **Team & Shifts:** 24-hour coverage window, active specialist roster, and shift handover panel.
5. **Audit Log:** Immutable event stream tracking every ticket reassignment, status change, and setting update.
6. **Settings:** Inbound email channel configuration, SLA policy rules, priority matrix, and role management.

---

## 4. Screen Specifications & Functional Wireframes

### Screen A: Overview (Dashboard)
Modeled directly after `Opsdesk v2.4 Overview` (`zip_0/stitch_secure_ticket_management_system/design_3_simple_clean_overview/screen.png`):

```
+--------------------------------------------------------------------------------------------------------+
| Customer Support / Thursday, Oct 24                                                                    |
| Overview                                                      [Filter: All Clients ▾]  [⬇ Export Report]|
| Summary of customer support activity today.                                                            |
+--------------------------------------------------------------------------------------------------------+
| [ Open Tickets       • ] | [ Avg Response Time  • ] | [ Resolved Today     • ] | [ Team Available     • ] |
|   38 active                |   11 min                 |   96% (+1%)              |   8 of 10 online         |
|   • 4 need quick reply     |   Goal: under 15m        |   Past 7 days: 94 closed |   2 on break             |
+--------------------------------------------------------------------------------------------------------+
| Urgent Tickets (4 need attention)      Live updates • | Team on Duty               Active Now           |
| +---------------------------------------------------+ | +----------------------------------------------+ |
| | Issue & Customer       | Priority | Time Left |Ass| | | • Marcus Vance (Support Lead)     3 assigned | |
| | Payment error check... | • Urgent | ⏱ 24 min  |MV | | | • Elena Rostova (Tech Support)     2 assigned | |
| | Staff login problem    | • High   | 1h 15m    |ER | | | • David Kim (Specialist)           4 assigned | |
| | Exporting audit log    | • High   | 2h 40m    |[Take]| | Sofia Chen (On Break)            Available  | |
| | Account notif delay    | • Normal | Tomorrow  |DK | | +----------------------------------------------+ |
| +---------------------------------------------------+ | [ ⇄ Hand over shift                          ] |
| Showing 4 of 38 tickets               View all tickets →| +----------------------------------------------+ |
| ---------------------------------------------------- | System & Security                      Healthy | |
| Weekly Escalation Trend                              | | ✔ All systems normal                           | |
| Down 14% compared to standard mid-quarter volume     | | ✔ Security fully protected                     | |
| [ ▃ ▅ █ ▂ ▂   ]                                      | | ⏱ Last checked: Just a few minutes ago        | |
+------------------------------------------------------+--------------------------------------------------+
```

### Screen B: Email Inbox (Three-Pane Interface)
Designed to provide complete context during email triage:
* **Pane 1 (Left 25%):** Email inbox list with unread markers, sender client badge, received timestamp, and attachment indicators.
* **Pane 2 (Center 50%):** Selected email conversation viewer. Shows verified sender headers, cryptographic DKIM/SPF verification pill (`✔ Verified Sender`), sanitized email body, and inline attachment previews.
* **Pane 3 (Right 25%):** Contextual Ticket Rail. Shows if this email already belongs to an existing ticket (`#TCK-00142`) or displays a one-click action: `[+ Create Ticket from Email]`.

### Screen C: Tickets (Ticket List & Quick Filter Engine)
Modeled directly after `Opsdesk v2.4 Tickets` (`zip_0/stitch_secure_ticket_management_system/design_3_simple_clean_ticket_list/screen.png`):

```
+--------------------------------------------------------------------------------------------------------+
| Tickets                                                                     [⬇ Export CSV] [+ New Ticket]|
| All customer requests and support issues                                                               |
+--------------------------------------------------------------------------------------------------------+
| [ 🔍 Search tickets by title, client, or ID...       ⌘F ]  [Priority: All ▾] [Client: All ▾] [Assignee: All ▾] |
| [All Open 38]  [Assigned to Me 4]  [Urgent 4]  [Pending Client 12]  [Resolved 124]                     |
+--------------------------------------------------------------------------------------------------------+
| TCK ID  | CLIENT & CONTACT    | SUBJECT               | PRIORITY   | STATUS      | ASSIGNEE | SLA DUE   |
|---------+---------------------+-----------------------+------------+-------------+----------+-----------|
| -00142  | Apex Global (Sarah) | Payment checkout er...| • P1 Crit  | • In Prog   | MV Vance | ⏱ 18m left|
| -00139  | Vanguard (Dominic)  | Login issue with SS...| • High     | • Assigned  | ER Elena | 1h 12m    |
| -00138  | Meridian (Dr. Aris) | Security cert expir...| • High     | • In Prog   | MV Vance | 2h 45m    |
| -00135  | Nexus (Lucas Z.)    | Request daily limit...| • Medium   | • Pend Client| DK Kim  | Tomorrow  |
| -00131  | Bluefin (Ken M.)    | Quarterly activity ...| • Low      | • Open      | Unassign | 3 days    |
| -00129  | HyperScale (SRE)    | Database lag after ...| • P1 Crit  | • In Prog   | MV Vance | ⏱ 32m left|
+--------------------------------------------------------------------------------------------------------+
| Showing 1-7 of 38 tickets                                                          [<] [1] 2 3 4 [>]    |
| ------------------------------------------------------------------------------------------------------ |
| [ON-DUTY LEAD: Alex Mercer (Until 6 PM)] | [ATTENTION: #TCK-00142 needs response] | [QUICK: Contact On-Call]   |
+--------------------------------------------------------------------------------------------------------+
```

### Screen D: Ticket Details & Conversation Workspace
* **Top Header:** Ticket ID (`#TCK-00142`), Client Organization, Status Dropdown, Priority Badge, and SLA Countdown Timer (`⏱ 18m until First Response Breach`).
* **Main Left Panel (70%):**
  * Original Inbound Email block with collapsible RFC headers.
  * Tabbed activity stream: **Public Client Conversation** vs **Internal Engineering Notes** (highlighted in soft warm yellow for clear differentiation).
  * Rich-text editor supporting Markdown, code snippets, and evidence pasting.
* **Right Contextual Rail (30%):**
  * **Client Details:** SLA Tier (Enterprise Priority Plan), primary contact email, account manager (`David Kim`).
  * **Assignment & Handover:** Assigned Specialist avatar (`Marcus Vance`), shift status, and `[Reassign / Handover]` button.
  * **Evidence & Artifacts Vault:** List of verified screenshots, PDFs, logs, and screen recording videos (`.mp4`), each displaying file size, virus-scanned badge (`✔ ClamAV Clean`), and an authorized temporary download link.
  * **Resolution Checklist:** Requires root-cause category and resolution note before enabling the `[Mark Resolved]` button.

### Screen E: Team & Shifts (Shift Operations)
Modeled directly after `Opsdesk v2.4 Team & Shifts` (`zip_3/stitch_secure_ticket_management_system/design_3_simple_clean_team_shifts/screen.png`):
* **KPI Metrics:** `On duty now: 8 of 11`, `Next shift handover: 1h 36m (at 4:00 PM)`, `Open tickets covered: 100% (19 active tickets assigned)`.
* **24-Hour Coverage Window:** Interactive bar chart visualizing specialist coverage across 4-hour slots (`00:00-04:00`, `04:00-08:00`, `08:00-12:00`, `12:00-16:00 (Current)`, `16:00-20:00`, `20:00-24:00`).
* **Rostered Specialists List:** Shows avatar, name, availability pill (`Available`, `On break`, `Offline`), active ticket count, average resolution time, and quick action buttons `[Reassign]`, `[Hand over]`.
* **Hand Over Shift Side-Panel:** A guided 2-step form:
  1. *Passing tickets to:* Dropdown selecting on-duty incoming lead.
  2. *Quick note for the next shift:* Contextual textarea for urgent notes.
  3. Action: `[Complete handover ▷]` atomically transferring all open tickets.

### Screen F: Audit Log (Immutable Record History)
Modeled directly after `Opsdesk v2.4 Audit Log` (`zip_3/stitch_secure_ticket_management_system/design_3_simple_clean_audit_log/screen.png`):
* Filter pills: `[All actions]`, `[Ticket updates]`, `[Shift handovers]`, `[Settings changes]`.
* Search field: `Search actions by person or ticket...`
* Audit Table Columns: `Time`, `Person`, `Action Taken`, `Item Affected`, `Status`.
* Guaranteed Banner: `🛡️ Immutable Record History: Audit records are saved automatically and cannot be deleted or altered. Every modification across tickets, shift rosters, and platform settings is permanently retained for security and accountability.`

### Screen G: Register Issues & Complaints (Multi-Issue Batching)
Modeled directly after `Register Issues & Complaints` (`zip_1/screen.png`):
* Client-facing interface allowing clients to submit multiple distinct tickets in a single verified batch.
* **Evidence Isolation Guarantee:** Explicit assurance that attachments uploaded under Complaint #1 never cross-pollinate with Complaint #2.
* Dynamic card structure: `Complaint #1` (Classification: Report a Bug / Billing / Access; Urgency; Description; Evidence Dropzone) with an `[+ Add Another Complaint to this Batch]` button.
* Encrypted dispatch pill guaranteeing AES-256 encryption at rest and antivirus inspection.

---

## 5. Responsive Behavior & Accessibility (WCAG 2.1 AA)

* **Desktop (≥ 1280px):** Full two- and three-column operational layouts with pinned sidebar and live update rails.
* **Tablet (768px - 1279px):** Collapsible sidebar (hamburger toggle), contextual rails convert into slide-over drawers.
* **Mobile (< 768px):** Single-column stacked layout; bottom action bar for primary actions (`[Take Ticket]`, `[Reply]`, `[Handover]`).
* **Keyboard Navigation:** Full `Tab` / `Shift+Tab` focus traps in dialogs; global shortcuts:
  * `⌘K` or `Ctrl+K`: Global search for tickets, emails, and audit logs.
  * `⌘F` or `Ctrl+F`: Table filter focus.
  * `J` / `K`: Move up/down ticket list.
* **Contrast Compliance:** All text tokens exceed a 4.5:1 contrast ratio against container backgrounds (carbon text `#1a1c1c` on white `#ffffff` achieves 16.5:1).
