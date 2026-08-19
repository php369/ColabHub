# Future Plans

Running log of things that are **not urgent** but worth doing eventually — noticed during other
work, deliberately deferred rather than actioned immediately. Not a phase plan (see
`MASTER_PLAN.md` / `DESIGN_REFRESH_PLAN.md` / `GENERALIZATION_PLAN.md` for those) — items here have
no owner, no deadline, and no phase number. Pick one up whenever it's convenient; append new ones
as they come up rather than letting them get lost in chat history.

Each entry: what, why it's not urgent now, and what triggers picking it up.

---

## Multi-instance prerequisites (before scaling past 1 Render instance)

**What:** two things silently break correctness — not just capacity — if a second API instance is
added without addressing them first:
- **Rate limiting is in-memory** (`middleware/userRateLimit.ts`, `express-rate-limit`'s default
  store, no Redis backing). Two instances means two independent counters — every user's effective
  rate limit silently doubles.
- **`authContextCache`** (the 60s role/permission cache backing the auth-path fix) is in-process,
  with invalidation hooks that only fire on the instance that made the write. At 2+ instances, a
  role change or coordinator flip on one instance won't reach the other for up to 60s.
  `MASTER_PLAN.md`'s D24 consciously decided this cache "stays in-process" for a single-instance
  world — at multi-instance scale someone needs to re-accept that tradeoff explicitly (or move it
  to Redis too), not assume it still holds.

**Why not urgent:** currently on a single Render instance; both are non-issues until a second API
replica is actually added (per the 10k-user plan in `MASTER_PLAN.md`'s capacity section).

**When to pick this up:** before adding a second Render API instance (D25/9B.2 territory, or the
10k-user scale-up). Wire Redis-backed rate limiting first; explicitly re-decide the
`authContextCache` tradeoff (Redis-backed or accept the staleness window) second.
