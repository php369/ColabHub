# Generalization Status — execution trace

Companion to [GENERALIZATION_PLAN.md](GENERALIZATION_PLAN.md). **This file is the source of truth
for what has been executed.** Before executing phase N, confirm its stated prerequisite is `DONE`
here and spot-check 2–3 of its evidence bullets — then proceed without re-auditing the codebase.

Update protocol (at the end of each phase): set status `DONE`, fill date + commit hash, and append a
tight evidence section below with 3–8 concrete, checkable claims (files created, tests passing,
behaviors demonstrated). Keep entries short — this file should stay legible, not become a second
`DESIGN_REFRESH_STATUS.md` (305KB).

| Phase | Title | Status | Completed | Commit |
|-------|-------|--------|-----------|--------|
| W1 | Faculty window visibility (application/submission/assessment) | NOT STARTED | — | — |
| W2 | Grade-release fix (window removal + real visibility leak + GD3 enforcement gaps) | NOT STARTED | — | — |
| G0 | Institute model + auth-path institute resolution | NOT STARTED | — | — |
| G1 | Scoping infrastructure (denormalization + shared frontend context) | NOT STARTED | — | — |
| G2 | Institute Enrolment admin flow | NOT STARTED | — | — |
| G3 | Generalized user onboarding | NOT STARTED | — | — |
| G4 | Term Plan institute picker | NOT STARTED | — | — |
| G5 | Eligibility Upload institute selector | NOT STARTED | — | — |
| G6 | Admin home: cross-institute fleet view | NOT STARTED | — | — |
| G7 | Feedback page institute filter | NOT STARTED | — | — |
| G8 | Control Panel institute scoping | NOT STARTED | — | — |
| G9 | Notification Rules institute scoping | NOT STARTED | — | — |
| G10 | Master Control institute filter + Add User | NOT STARTED | — | — |
| G11 | View-only dashboard redesign | NOT STARTED | — | — |
| G12 | Cloudflare Turnstile rollout confirmation | NOT STARTED | — | — |
| G13 | WhatsApp OTP mandatory mobile verification | NOT STARTED | — | — |

---

## Evidence log

*(Appended per phase on completion — newest at the bottom.)*
