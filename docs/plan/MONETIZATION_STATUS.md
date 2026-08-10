# Monetization Status — execution trace

Companion to [MONETIZATION_PLAN.md](MONETIZATION_PLAN.md). **This file is the source of truth for
what has been executed.** Before executing phase N, confirm its stated prerequisite is `DONE` here
and spot-check 2–3 of its evidence bullets — then proceed without re-auditing the codebase.

Update protocol (at the end of each phase): set status `DONE`, fill date + commit hash, and append a
tight evidence section below with 3–8 concrete, checkable claims (files created, tests passing,
behaviors demonstrated). Keep entries short and legible.

**Phase numbers are not execution order** — recommended order is **M0 → M1 → M4 → M2 → M3 → M5 →
M6 → M8** (M7 anytime after M0); each phase's Prerequisite line in the plan is authoritative. In
particular, M4 (payment core) runs *before* M2 (onboarding pays through it).

| Phase | Title | Status | Completed | Commit |
|-------|-------|--------|-----------|--------|
| M0 | Schema + role foundation | TODO | | |
| M1 | Server-side authorization + institute-wide access gating | TODO | | |
| M2 | Redesigned self-serve onboarding, payment, and DNS-unlock flow | TODO | | |
| M3 | Institute-admin dashboard, nav, and scoped user-management UI | TODO | | |
| M4 | Razorpay integration: checkout UI + recurring subscriptions + webhooks | TODO | | |
| M5 | Global-admin promo-code management panel | TODO | | |
| M6 | Landing page pricing + FAQ section | TODO | | |
| M7 | Platform hygiene (AuditLog retention + MoM streaming) | TODO | | |
| M8 | Security hardening & review pass | TODO | | |

---

## Evidence log

*(entries appended here as phases complete, one `### M<N> — <Title> (<date>)` section each)*
