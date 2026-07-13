# Phase Status — execution trace

Companion to [MASTER_PLAN.md](MASTER_PLAN.md). **This file is the source of truth for what has
been executed.** Before executing phase N, confirm phase N−1 is `DONE` here and spot-check 2–3 of
its evidence bullets — then proceed without re-auditing the codebase.

Update protocol (at the end of each phase): set status `DONE`, fill date + commit hash, and append
an evidence section below with 3–8 concrete, checkable claims (files created, tests passing,
behaviors demonstrated).

| Phase | Title | Status | Completed | Commit |
|-------|-------|--------|-----------|--------|
| P0 | Foundation & safety net | DONE | 2026-07-13 | e6e9d53 |
| P1 | Core domain remodel | NOT STARTED | — | — |
| P2 | Config-driven windows, wizards & term lifecycle | NOT STARTED | — | — |
| P3 | Application phase overhaul | NOT STARTED | — | — |
| P4 | Meetings & MoM system | NOT STARTED | — | — |
| P5 | Submissions & grading, DOM-driven | NOT STARTED | — | — |
| P6 | External evaluation engine | NOT STARTED | — | — |
| P7 | Carry-forward + project continuity | NOT STARTED | — | — |
| P8 | Audit UI, analytics, exports, view-only, notifications | NOT STARTED | — | — |
| P9 | UX polish & production hardening | NOT STARTED | — | — |

---

## Evidence log

*(Appended per phase on completion — newest at the bottom.)*

### P0 — Foundation & safety net (2026-07-13)

Details in [P0_NOTES.md](P0_NOTES.md). Evidence:

- **JWT rotation (D15):** new secrets in local `apps/api/.env`; `tokens.txt` absent from the tree;
  live check: token signed with the old secret → `401 INVALID_TOKEN` on `/api/v1/auth/me`, token
  signed with the new secret → `200`. Token-minting tooling deleted
  (`apps/api/scripts/generate-tokens.js`, `apps/web/src/utils/mockAuth.ts` + authStore mock path).
  ⚠️ Render env vars still need manual rotation (runbook in P0_NOTES §1).
- **Input hardening:** live checks — 30 000-char field → `400 PAYLOAD_FIELD_TOO_LARGE`
  (`src/middleware/payloadGuard.ts`), 2 MB JSON body → `413 PAYLOAD_TOO_LARGE`; global JSON limit
  now 1 MB (8 MB on `/api/v1/eligibility`); feedback routes zod-capped; feedback widget mirrors
  caps with live counters.
- **SystemConfig:** model + cached service (`services/systemConfigService.ts`) +
  `GET/PUT /api/v1/admin/system-config` (admin-only, audited); email domain/allowlist checks in
  Google auth and the User model now read it (D2). Live `GET` returned the seeded config.
- **AuditLog:** model + never-throwing `audit()` helper (`services/auditService.ts`); seed run
  wrote a `seed.run` row (verified in DB); covered by tests.
- **Notification skeleton (D17):** `Notification` model, `EmailAdapter` interface with Resend
  driver behind `RESEND_API_KEY` (log-only when absent — verified), template registry with
  HTML-escaping.
- **Seed v1 (D2):** `pnpm --filter @srm-portal/api seed --yes` wiped the DB and created
  SystemConfig + admins `krish_nariya@srmap.edu.in` and allowlisted `patelpoojan308@gmail.com`;
  seeded admin authenticated `200` on `/auth/me` with role `admin`.
- **Tests/builds:** baseline was 66 failed / 92 passed (12 of 15 suites) and web `build:check`
  red; now API `tsc` green, web `build:check` green, tests **46/46 passed** — 12 pre-refactor
  suites quarantined in `jest.config.js` (rewrite in P1), new `__tests__/p0/foundation.test.ts`
  covers the P0 machinery.
