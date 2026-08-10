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
| M0 | Schema + role foundation | DONE | 2026-08-10 | a53075f |
| M1 | Server-side authorization + institute-wide access gating | DONE | 2026-08-10 | (pending) |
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

### M0 — Schema + role foundation (2026-08-10)

- Advisor consulted before executing (schema-change checkpoint per plan protocol); flagged two
  correctness issues, both applied: no Mongoose `default` on `accessState`/`billingStatus`/`plan`/
  `seatLimit`/`requestedTier` (grandfathering integrity per plan line 170) and an uppercase-normalizing
  setter on `PromoCode.code` (collision prevention).
- `'institute-admin'` added to `UserRole` (`apps/api/src/models/User.ts:9,85`), `EffectiveRole`
  (`apps/api/src/services/authService.ts:13`), and the web mirror
  (`apps/web/src/types/index.ts:6`) — type + enum array both updated (enum drives Mongoose-level
  document validation, not just tsc).
- `Institute` (`apps/api/src/models/Institute.ts`) extended with `plan`, `seatLimit`,
  `requestedTier`, `adminSetPrice`, `accessState`, `billingStatus`, `razorpaySubscriptionId`,
  `razorpayCustomerId`, `paymentMethodStatus`, `nextBillingDate`, `gracePeriodEndsAt`,
  `billToUniversity`, `legalName`, `gstin` (regex-validated 15-char GSTIN format),
  `billingAddress`/`payerAddress` (shared `BillingAddressSchema`, state required for CGST/SGST vs.
  IGST) — all optional, zero defaults on the gating fields.
- Three new models created and registered in `apps/api/src/models/index.ts` (both the value-export
  and type-export lists): `PromoCode` (uppercase-normalized `code`, active/inactive toggle),
  `InstitutePocEmailOtpVerification` (mirrors `InstitutePocOtpVerification.ts` exactly: salted
  hash, `expireAfterSeconds: 0` TTL index, 5-attempt cap, unique `instituteId`), `PaymentRecord`
  (subtotal/discount/cgst-sgst-igst/total, immutable MD12 payer+addressee snapshot sub-schemas,
  partial-unique `ourInvoiceNumber` index).
- `tsc -p apps/api/tsconfig.build.json` green; `pnpm --filter web build:check` green (tsc +
  vite build, 4074 modules).
- New test suite `apps/api/src/__tests__/m0/schemaFoundation.test.ts` (5 tests, all passing):
  creates a throwaway document against each new/changed model with only required fields, and
  confirms the pre-seeded legacy Institute has every new gating field (`accessState`,
  `billingStatus`, `plan`, `seatLimit`, `requestedTier`) unset.
- Full API suite re-run after the change: 37 suites / 267 tests, all passing — zero regressions.
- No route/service/UI wiring — verified additive-only by inspection (`ROLE_NAVIGATION` is
  `Record<string, ...>`, not `Record<UserRole, ...>`, so it doesn't require an `institute-admin`
  entry yet; that's M3's job) and by the full-suite pass above.

### M1 — Server-side authorization + institute-wide access gating (2026-08-10)

- **`authorize()`/`rbacGuard()` needed no code change** (already `(...allowedRoles: EffectiveRole[])`,
  generic) — the actual work was widening each MD7 route's call-site allow-list plus a per-route
  tenant-match check. `rbac.ts`'s hardcoded `studentGuard`/`facultyGuard`/`adminGuard` gate zero MD7
  routes, so left untouched. `getUserPermissions()` (`middleware/auth.ts`) gained an
  `'institute-admin'` entry (institute-scoped subset of admin's).
- **MD7 allow-list wired on exactly the four current routes** — Term Plan (`terms.ts`), Eligibility
  Upload (`eligibility.ts`), Control Panel (`control.ts` + the separate `windows.ts` the frontend's
  delete/bulk-delete actually calls — found by checking the real frontend call sites, not assumed),
  Notification Rules (`admin.ts`'s `/notification-channels`, not `/system-config`). Scoped
  Master-Control routes and Billing don't exist until M3/M4 and will get `institute-admin` at
  construction time. **`terms.ts`'s `/project-types` deliberately stays `admin`-only**: `ProjectType`
  is a global cross-institute catalog (globally-unique `code`, no `instituteId`) — widening it would
  let one tenant mutate what every tenant reads.
- **Every widened route got a real tenant-match check**, not just a role check: `terms.ts` pins a
  non-admin's `POST /` to `req.user.instituteId` (ignoring a body-supplied one) and 404s
  activate/archive/tracks/finalize for a term/track the caller's institute doesn't own;
  `eligibility.ts` same pin on all 3 uploads + `track-roster` ownership check; `admin.ts`'s
  `resolveAdminInstituteId` (previously trusted **any** caller's `?instituteId=`, admin or not — a
  live gap this phase closed before it could be exploited) now pins non-admin callers server-side,
  with a typed 400 (`NO_INSTITUTE_SCOPE`) rather than passing an `undefined` instituteId through to a
  Mongo query if one were ever missing (the User schema's self-heal has its own null-returning escape
  once >1 institute exists, so this isn't provably unreachable — fail loudly, don't assume);
  `control.ts`/`windows.ts`'s existing `role === 'admin' ? ... : req.user.instituteId` pattern already
  covered `institute-admin` for free by construction. `control.ts`'s `/users/stats` was found fully
  **unscoped** (a pre-existing cross-institute leak for coordinator/view-only too) and scoped to match
  `/stats`'s existing pattern — covered by its own cross-institute test, not just inspection.
- **`Institute.accessState` gating lives in `authenticate`** (`middleware/auth.ts`), re-derived every
  request via the existing 60s `getInstituteByIdCached` (invalidated on every Institute write, same
  discipline as G14's DNS gate) — never a stale/client-trusted value. `frozen-pending-dns` and
  `suspended-non-payment` block every request (403, specific error codes); `overdue` blocks nothing
  (MD4); a missing/unset `accessState` (every legacy institute) grandfathers to `active`; `admin` is
  never gated (no `instituteId`, GD8). No Billing-route exemption under `suspended-non-payment` yet —
  nothing exists to exempt until M3/M4 build it. `GET /auth/me` needed no exemption from the gate at
  all: it does its own manual token check and never goes through `authenticate`, so it stays reachable
  under every `accessState` automatically — worth recording so M2 doesn't go build an exemption
  mechanism that turns out to be unnecessary.
- **Seat-cap (MD6) enforced via one choke point** (`assertSeatAvailable`/`SeatLimitError`,
  `instituteService.ts`) called on both real user-creation paths: `eligibilityUploadService.upsertUser`
  and `admin.ts`'s `POST /users/add`. **The plan's assumed third path — "domain-match
  auto-provisioning at first Google login" — does not exist in the current code**: verified by test
  (a brand-new email with a matching domain gets `NOT_ELIGIBLE`, not auto-provisioned) and by tracing
  `checkUserAuthorization`, which only authorizes via `config.ADMIN_EMAIL` (no `instituteId`, never
  capped) or a pre-existing `User` doc — and a pre-existing doc always takes `auth.ts`'s "update
  existing user" branch, never "create new user." Recorded here as a plan-vs-code correction, not
  silently built around, so M2 doesn't re-inherit the assumption.
- **MD13 atomic transfer** (`transferInstituteAdmin`, `adminService.ts`) uses one ordered
  `User.bulkWrite` (**promote-target-first**), not a Mongo transaction — verified directly that
  `mongodb-memory-server`'s default (non-replica-set) test topology rejects `startTransaction()`, and
  the app has no existing transaction usage to lean on. A transient two-institute-admins window is
  accepted as a bounded, self-correcting over-grant (never a zero-admin window) — the same trade-off
  MD9 already accepts for coordinator scoping. Rejects transfer-to-self/student/cross-institute with
  specific error codes; `invalidateAuthContext()` called explicitly on both users post-write since
  `bulkWrite` bypasses the `post('save')`/`post('findOneAndUpdate')` hooks that normally do this —
  verified by test that the demoted actor's very next request (same, now-stale JWT) is denied an
  institute-admin route immediately, not after the 60s cache TTL. The global admin's existing
  `PATCH /admin/users/:userId/role` (`updateUserRole`, `adminService.ts`) is the only path that can
  *increase* the institute-admin count — extended to accept `'institute-admin'`, reject assigning it
  to a student (typed `RoleUpdateError`), and return a non-blocking `warning` when it would create
  >1 or leave 0 institute-admins.
- New test suite `apps/api/src/__tests__/m1/instituteAdminAccess.test.ts` (22 tests, all passing):
  cross-institute isolation (terms/eligibility/`/control/users/stats`), all 4 `accessState` values,
  seat-cap on both real creation paths + legacy-institute no-op, MD7 exclusions (Institute Enrolments,
  Feedback both still 403 an institute-admin), and every MD13 invariant including the
  cache-invalidation timing check.
- `tsc -p apps/api/tsconfig.build.json` green; `pnpm --filter web build:check` green (tsc + vite
  build, 4074 modules — no web-side changes needed beyond M0's already-landed type mirror).
- Full API suite re-run: 38 suites / 289 tests, all passing — zero regressions (267 pre-existing + 22
  new).
