# Future Plans

Running log of things that are **not urgent** but worth doing eventually — noticed during other
work, deliberately deferred rather than actioned immediately. Not a phase plan (see
`MASTER_PLAN.md` / `DESIGN_REFRESH_PLAN.md` / `GENERALIZATION_PLAN.md` for those) — items here have
no owner, no deadline, and no phase number. Pick one up whenever it's convenient; append new ones
as they come up rather than letting them get lost in chat history.

Each entry: what, why it's not urgent now, and what triggers picking it up.

---

## AuditLog retention policy

**What:** `AuditLog` (`apps/api/src/models/AuditLog.ts`) has no TTL index and no purge job —
unlike `Notification`, which has both (D23: 90/180-day TTL, `retentionService.ts` purge job in
`worker/jobs.ts`). Every mutating write platform-wide creates a row, forever.

**Why not urgent:** checked actual write volume (2026-08-09) — the 87 `audit()` call sites log
small targeted diffs (e.g. `{status: 'approved'}`, `{role: oldRole}`), not full document
snapshots, matching the capacity plan's own "~1KB/write" estimate. At ~1,000 projects/semester
across applications, meetings/MoM, grading, and admin actions, that's roughly 50k–120k rows/year,
~100–200MB/year — nowhere near Atlas M10's 10GB. Not a storage-growth risk at current or projected
3k-user scale.

**When to pick this up:** general hygiene pass, or once multi-institute volume makes the log
genuinely large. When it happens:
- **Don't hard-delete per semester** — audit logs earn their value over time for exactly the
  "why did faculty X reject this six months ago" case (accountability/dispute-resolution use).
  Privacy Policy §11 makes no fixed retention promise, so there's no compliance blocker either way.
- Prefer a long TTL (2–3 years) or, better, export-to-R2-then-delete so old rows are cheaply
  archived rather than lost outright — same shape as the existing `Notification` retention job.
- While touching this: the 5 current indexes (`{entity,entityId,createdAt}`,
  `{actor.userId,createdAt}`, `{termId,createdAt}`, `{instituteId,createdAt}`, bare `{createdAt}`)
  overlap heavily and cost more than the documents at this row size — worth consolidating against
  the audit viewer's actual query shapes (`services/auditService.ts`'s `buildAuditQuery`) rather
  than reviewing in isolation.
- `before`/`after` are typed `Mixed` with no size cap enforced in `audit()` itself. Current callers
  are disciplined (verified by sampling), but nothing stops a future caller from passing a full
  `doc.toObject()` on a large document and silently changing the per-row math. A size guard
  (truncate + flag oversized payloads) in `services/auditService.ts`'s `audit()` would make the
  ~1KB/row assumption durable instead of just currently-true.

## MoM file route: stream instead of buffer

**What:** `GET /meetings/:id/mom/file` (`apps/api/src/routes/meetings.ts:301`,
`meetingService.getMomFileForUser`) fetches the full PDF from R2 into a `Buffer` and `res.send()`s
it, rather than piping the R2 response stream through. Deliberate (D28/Phase 10): the streaming
route exists so a pasted URL can't bypass the frontend canvas renderer, which needs the whole
pipeline to stay server-authenticated rather than a presigned R2 URL.

**Why not urgent:** estimated load (2026-08-09) at ~1,000 projects × 4–5 meetings/semester ≈
4,000–5,000 MoMs/semester, even generously assumed at 5–8 views each — tens of thousands of
requests/year, a few per hour on average with modest grading-week bursts. Negligible next to the
300–600 concurrent request bursts already budgeted for deadline windows in the capacity plan.

**When to pick this up:** only if MoM viewing volume grows enough that per-request full-PDF
buffering becomes a real memory/CPU line item (multiple large institutes, much higher view
frequency, or larger average PDF size). Swap the buffer-then-send for a piped stream from R2's
GetObject response body.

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
