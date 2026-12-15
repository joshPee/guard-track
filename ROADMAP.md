# GuardTrack Admin Portal — Feature Roadmap

Prioritized follow-up work identified from a full scan of the authenticated
`(dashboard)` routes. Aligned with the phased upgrade plan in `sysupgrd.txt`.

Scope note: public/kiosk routes (`/directory`, `/assignments`, `/check-in`,
`/account`, `/login`) are excluded — they are not admin portal pages.

## Tier 1 — Quick wins (no schema changes, high value)

| # | Item | Page(s) | Effort |
|---|------|---------|--------|
| 1 | Pending-approvals inbox + exception queue on Dashboard | `dashboard` | Small |
| 2 | Search/filter + row drill-down on Live Operations | `live-operations` | Small |
| 3 | Copy previous day/week + conflict warnings on Daily Assignments | `daily-assignments` | Medium |
| 4 | Unified guard timeline (attendance + leave + incidents + occurrences + discipline + training) | `guards/[id]` | Medium |
| 5 | Occurrence Book edit/correct with audit + export/print | `occurrence-book` | Medium |
| 6 | Approval/rejection comments + attachment upload on Leave | `leave` | Medium |
| 7 | Audit Trail actor/action/entity filters + export + entity links | `audit-trail` | Small–Medium |
| 8 | Consolidate user management — Settings duplicates Users & Roles | `settings`, `users-roles` | Small |
| 9 | Heatmap day-detail modal + click-through to attendance | `heatmap` | Small |
| 10 | Standardize write gates on `permissions.ts` instead of `isSupervisor` | multiple | Small, touches many files |

## Tier 2 — Per-phase feature builds (maps to sysupgrd.txt phases)

### Phase 2 — Core Operations
- Schedule: week/day views, recurring templates, copy week/month, publish states, leave/conflict validation
- Attendance: exceptions-first view, bulk corrections with reason, late-reason workflow, printable day sheet
- Duty Points: per-shift coverage requirements, on-call contacts, QR/checkpoint links
- Guards: CSV import, saved filters, bulk activate/deactivate, duplicate detection

### Phase 3 — Operations & Response
- Incidents: severity/SLA timers, escalation, evidence attachments, linked records, timeline/comments
- Response Operations: responder ETA/availability, dispatch checklist, unacknowledged escalation
- Shift Handover: checklist templates, carry-forward items, signatures, print summary, overdue reminders
- Daily Activity Reports: auto-draft from incidents/attendance/occurrences/leave, revision comments, PDF export

### Phase 4 — Asset & Access Control
- Visitor Management + Equipment Assets are read-only proxies to external portals.
  Decision needed: richer read-only dashboards (sync health, alerts, deep links) vs.
  in-house modules. Option A is cheap; option B is a migration project — scope separately.

### Phase 5 — Administration & Insights
- Reports: custom date ranges, period comparison, zone/duty-point breakdown, scheduled/email reports
- Disciplinary: severity, hearing dates, evidence, expiry/review reminders, approval workflow
- Training: mandatory-course matrix, expiry alerts, quiz scores/certificates, compliance export

### Phase 6 — System Administration & Security
- Users & Roles: role templates, permission-diff preview, invite/reset flows, force logout, change history
- Settings: notification channels, working days/holidays, timezone, backup/export, session/security controls

## Tier 3 — Cross-cutting platform work

- **Notification/alert center** — one bell aggregating pending approvals, overdue
  handovers, expiring training, understaffed posts. Needs a notification model;
  build once, reuse everywhere.
- **Deep-link standard** — every entity reference routes to its detail view.
- **Export framework** — extend the existing PDF/CSV pattern (reports) to audit
  trail, occurrence book, leave register, rosters.
- **Mobile quick actions** — one-tap "log occurrence," "mark attendance",
  "acknowledge handover" for supervisors on the floor.

## Suggested sequencing

1. **Now:** Tier 1 items 1–4, 8, 10 — wiring existing data, immediate visible value.
2. **Phase 2 alignment:** Tier 1 items 5–7 + Schedule/Attendance/Duty Points builds.
3. **Phase 3 alignment:** incident/response/handover/report upgrades.
4. **Decide Phase 4 direction** (proxy dashboards vs in-house modules) before committing.
5. **Phase 5–6:** insights, HR compliance, then security/admin hardening.
6. **Phase 7:** integration testing pass over everything above.

## Open questions / flags

- **Visitor/Equipment portals** are external apps (`pcc-vms.vercel.app`,
  `psec-inv.vercel.app`). Full module ownership per Phase 4 is a migration
  project, not a page upgrade.
- `sysupgrd.txt` requires a Phase 0 system audit report before code changes.
  The page scan above covers the audit's "existing modules / required
  improvements" deliverable in summary form; a formal audit document can be
  produced if needed before implementation begins.
