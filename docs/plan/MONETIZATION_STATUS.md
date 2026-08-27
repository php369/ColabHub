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
| M1 | Server-side authorization + institute-wide access gating | DONE | 2026-08-10 | c385e48 |
| M2 | Redesigned self-serve onboarding, payment, and DNS-unlock flow | DONE | 2026-08-18 | 378bb95 |
| M3 | Institute-admin dashboard, nav, and scoped user-management UI | DONE | 2026-08-18 | 8af531f |
| M4 | Razorpay integration: checkout UI + recurring subscriptions + webhooks | DONE | 2026-08-16 | 8afc82a |
| M5 | Global-admin promo-code management panel | DONE | 2026-08-19 | 99e34db |
| M6 | Landing page pricing + FAQ section | DONE | 2026-08-18 | 378bb95 |
| M7 | Platform hygiene (AuditLog retention + MoM streaming) | DONE | 2026-08-19 | be40741 |
| M8 | Security hardening & review pass | DONE | 2026-08-20 | cf531b8 (on top of 6197163/f521735/dab9979/e0a8ff2/cdbd01b) |
| M3.1 | Billing portal redesign (not in original plan — see below) | DONE | 2026-08-18 | d979d42 |
| M3.2 | Post-payment DNS verification moves into the dashboard (not in original plan — see below) | DONE | 2026-08-19 | 16e6503 |
| lockout-export | Billing lockout desk, honor-period continuation, Enrolments/exports/notifications | DONE | 2026-08-20 | cdbd01b |
| M3.3 | Dual-role institute-admin + coordinator (MD14, not in original plan — see below) | DONE | 2026-08-27 | 1cf418e |
| frozen-shell-redesign | Frozen `frozen-pending-dns` dashboard becomes a real shell (MD15/MD16) | CODE COMPLETE — verify-domain page reworked to the standard dashboard shell (PageRoot/PageHeader/AdminPageBody, no page card) per owner feedback; awaiting commit + visual verification | 2026-08-28 | 3f30c05 (shell + first-pass page) + uncommitted (design-guide rework) |
| tier-downgrade | Institution → Standard downgrade at cycle end, seat-gated (MD17 downgrade / MD18 / MD19) | DONE — owner-accepted 2026-08-28; live visual verification of the Billing "Plan" section deferred to owner | 2026-08-28 | 726c893 (core) + 34f5aab (routes/job) + 3f30c05 (UI) + d897865 (predicate cleanup) |
| tier-upgrade | Standard → Institution upgrade, immediate, delta-form + owner approval (MD17 upgrade / MD18 / MD19 / MD20) | DONE — owner-accepted 2026-08-28; live visual verification of the Billing/Enrolments UI deferred to owner | 2026-08-28 | 726c893 (core) + 34f5aab (routes/approval) + 3f30c05 (UI) + d897865 (predicate cleanup) |

> **PLANNED rows are specified but not yet executed.** They were added 2026-08-27 alongside locked
> decisions MD15–MD20 (see `MONETIZATION_PLAN.md`). Scope stubs are in the "Planned — not yet
> executed" section at the end of this file. Do not treat a `PLANNED` row as a satisfied prerequisite.
> Recommended execution order: `frozen-shell-redesign` → `tier-downgrade` → `tier-upgrade` (the
> downgrade is the lower-risk half of the tier-change mechanism; the upgrade adds the immediate-swap
> money path and the Enrolments approval stage on top).

**M3.1** is out-of-band scope, not one of MONETIZATION_PLAN.md's original M0–M8 phases — it replaces
the simple in-app `InstituteBillingPage` M3 built (that page's plan text never actually called for a
hosted billing portal) with a standalone, new-tab billing/subscription-management page. Recorded
here rather than folded into M3's own evidence, per that entry's own addendum note.

**M3.2** is also out-of-band scope. It changes **MD3's mechanics** (not its outcome): the plan
originally had a paid, `frozen-pending-dns` self-serve institute verify domain ownership on the
public, unauthenticated onboarding-token page. That page now redirects the POC to sign in instead —
DNS verification happens inside the authenticated dashboard's existing `InstituteFrozenDnsModal`.
The frozen-pending-dns -> active unlock condition, the webhook ordering, and the welcome email are
all unchanged. See below for why and what else moved.

**M3.3** is also out-of-band scope — a new locked decision (MD14) added on top of M3's console and
M1's role model, not a revision of either. It lets an institute-admin also hold the coordinator flag
(dual-role, switchable dashboard), per user request rather than the original plan text. See MD14 in
MONETIZATION_PLAN.md and the evidence entry below for the full mechanism.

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

### M4 — Razorpay integration: checkout UI + recurring subscriptions + webhooks (2026-08-16)

- **Advisor (Opus 5) consulted three times**: before execution (flagged the M2/M4 UI-sequencing
  question, a missing Billing-route accessState exemption, a missing webhook-dedupe schema, and
  the paise/money-unit gap — all resolved in that pass); mid-implementation after live Razorpay
  API experiments (validated the `addons`+`start_at` single-Subscription design, ruled out
  Offers, flagged real payload-shape and `subscription.completed` gaps); before marking `DONE`
  (caught a real bug — see below — plus two unmet verification criteria, both since satisfied).
- **Design verified live against Razorpay's own test-mode API** (not simulated): `POST /plans` +
  `POST /subscriptions` with `addons`/`start_at` confirmed structurally; `GET /v1/invoices?
  subscription_id=...` on a real created subscription showed the addon line item
  (`type: 'addon'`, `amount_due` = the addon amount) as a distinct pending invoice from the
  Plan's own recurring amount — proof cycle 1 is genuinely priced independently, not just that
  the API accepted the parameters. Razorpay Offers confirmed dashboard-only (no `POST /offers`) —
  ruled out for MD8, replaced by the addon mechanism.
- **Real bug found and fixed during the final advisor pass**: `RazorpayWebhookEvent`'s dedupe
  claim was written *before* the handler ran — a transient failure mid-handler (R2 error, Mongo
  hiccup) would leave the claim in place, so Razorpay's retry would hit the dedupe check and be
  silently dropped, permanently losing the payment (no success record, institute never unlocks).
  Fixed: the claim is deleted on handler failure so a retry re-processes
  (`webhookService.ts:processRazorpayWebhook`). Covered by a new test that fails the handler
  mid-flight and asserts the redelivery completes correctly.
- **Backend**: `services/paymentGateway/{razorpayGateway,checkoutService,webhookService,
  invoiceService,pricingService,gracePeriodJob}.ts`. Gateway is `fetch`-based (no SDK dependency,
  matching this repo's existing external-API convention), log-only-when-absent-credentials
  (matching `RESEND_API_KEY`'s pattern). New models: `RazorpayWebhookEvent` (event-id dedupe,
  TTL-bounded), `PlatformBillingConfig` (singleton, the one shared Standard-tier Plan id).
  `Institute` extended with `razorpayPlanId`, `recurringCycleAmounts` (the full-price cycle-2+
  breakdown frozen at checkout time, reused verbatim by every later `subscription.charged`
  webhook rather than re-deriving GST/promo logic from a bare Razorpay payment amount).
  `PaymentRecord` gained integer-paise validators plus a schema-level `pre('validate')` hook
  asserting `subtotal - discount + cgst + sgst + igst === total` exactly.
- **Webhook handler is capture-driven, not authorization-driven**: transitions
  `frozen-pending-dns` on `subscription.charged` with `paid_count === 1`, never on
  `subscription.activated` — correct regardless of whether the customer's chosen rail settles
  synchronously (card/UPI) or asynchronously (bank-mandate rails like eNACH). Handles
  `subscription.pending` (starts the MD4 2-day grace, `overdue`), `subscription.halted`
  (records `billingStatus: 'failed'`, doesn't force suspension — the lazy grace-period
  re-derivation is the sole enforcement authority per M1's original design, now actually
  implemented in `instituteService.getEffectiveAccessState` since M1 never set `gracePeriodEndsAt`
  to a real value), and `subscription.completed` (explicit arm, MD4 previously had none).
- **Billing-route `suspended-non-payment` exemption** (MD2) lives in `middleware/auth.ts`, keyed
  off `req.originalUrl` (not `req.path`, which `auditSafetyNet.ts`'s own comment documents as
  unreliable across nested routers) — verified with a real supertest pass through the actual
  route (not just the service function): a suspended institute-admin reaches `/billing/status`
  and `/billing/invoices` (200), every other route still 403s, and `frozen-pending-dns` is
  confirmed *not* exempted (only `suspended-non-payment` is, per MD2's literal wording).
- **Invoice generation**: `pdf-lib` (already a dependency, used for MoM signing), stored via
  `StorageService` under a new `invoices` R2 folder, sequential `INV-<year>-<seq>` numbering via
  the same atomic-counter pattern as `projectIdService.ts`'s `nextSequence`.
- **Frontend**: `pages/admin/billing/AdminCheckoutPage.tsx` at `/dashboard/admin/billing/checkout`
  — admin-only throwaway entry point (M2 replaces the trigger, not the checkout surface itself),
  restrained per the advisor's explicit read of FRONTEND_DESIGN_GUIDE.md for transactional
  surfaces (no Reveal/motion, no backdrop, no bento — hairline cards, `font-heading`,
  primary-only accent). Razorpay Checkout.js loads and opens a real payment modal (confirmed live
  — no CSP blocks it, `apps/web` ships none). `razorpayKeyId` comes from the checkout API
  response, not a `VITE_`-prefixed env var — one source of truth across Test→Live cutover.
- **Verified on port 5173** against a local API instance (`tsx watch`, uncommitted-safe working
  tree, dev-login-minted admin JWT) pointed at the same MongoDB Render's deployed API uses, with a
  throwaway test institute fully deleted afterward (0 leftover institutes/PaymentRecords/
  PlatformBillingConfig docs confirmed post-cleanup). This confirms the UI renders and behaves
  correctly, the breakdown math is right, and Razorpay Checkout.js loads and opens a real modal
  with no CSP block — it does **not** confirm the deployed Render API/frontend serve the same
  behavior, since the local process runs the working tree, not the deployed artifact, and the
  gateway was in log-only stub mode (no real Razorpay call left this process). `__viewport.html`
  at 390/768/1024/1440 in both themes — zero horizontal overflow at every width
  (`scrollWidth - innerWidth === 0` programmatically confirmed), correct 1-column→2-column
  layout shift, tokens flip correctly light↔dark with no page-specific theme code needed. The
  deployed-Render checkout path itself remains unverified.
- New test suite `apps/api/src/__tests__/m4/{pricingService,checkoutService,webhookService,
  billingRouteGating}.test.ts` — 41 tests, all passing: paise/tax-split identity including odd-paise
  rounding, GSTIN-state cross-validation (including legacy/current Andhra Pradesh code aliasing),
  promo rejection paths (inactive/expired/exhausted/wrong-tier/bogus), double-subscription guard,
  the full webhook state machine against Razorpay's own documented payload shapes, the
  handler-failure-releases-dedupe-claim fix, and the billing-route gating supertest pass.
- Also fixed along the way: `p8/viewOnlyGuard.test.ts`'s router-inventory + allowlist (a real
  safety net correctly catching an unlisted new router — not a bug in the net); a `Buffer`
  raw-body route would otherwise be walked byte-by-byte by `payloadGuard.ts`'s object-recursion
  guard (`Buffer.isBuffer` check added, general correctness fix for any future raw-body route,
  not just this one).
- `tsc -p apps/api/tsconfig.build.json` green; `pnpm --filter web build:check` green. Full API
  suite: 42 suites / 330 tests (267 pre-existing + 22 M1 + 41 new M4), zero regressions. One
  pre-existing, unrelated flaky test (`p6/externalEvaluation.test.ts`, panel-distribution
  counts) confirmed untouched by this diff (`git status` shows no local modification) and passed
  on a subsequent full-suite run — timing-flaky, not something this phase broke.
- **Post-DONE follow-up fix (2026-08-16, same-day advisor re-review):** the dedupe-release fix
  above (delete the `RazorpayWebhookEvent` claim on handler failure) had a second-order gap the
  advisor caught on a fresh pass: `handleSubscriptionCharged` saves the `PaymentRecord` as
  `success` *before* `institute.save()`. If `institute.save()` itself is what fails, the claim
  still gets released, but the retry's cycle-1 lookup matched on `status: 'pending'` — which no
  longer matches, since the record is now `success` — so the retry fell into the reconstruction
  branch and would have minted a **second** `PaymentRecord` (and a second invoice number) from
  `institute.recurringCycleAmounts`, silently duplicating a genuine payment. Fixed by matching
  first on `{razorpaySubscriptionId, razorpayPaymentId}` — the actual Razorpay payment id — before
  falling back to the `status:'pending'` lookup; when a match is found, the record/invoice write
  is skipped entirely and only the institute-side update (idempotent) retries. New regression test
  `'an institute-save failure after the PaymentRecord is already saved does not double-record on
  retry'` mocks `Institute.prototype.save` to throw once, confirms exactly one `PaymentRecord`
  survives across both delivery attempts with the same invoice number. Full suite re-run clean
  (330/330).
- **Deferred to M3/M6, recorded not fixed**: `recurringCycleAmounts` freezes the CGST/SGST-vs-IGST
  split at checkout time — an institute that changes its billing-address state after signup gets
  a stale tax split on recurring invoices until M3's billing-edit UI exists to address it.
  Generated invoices aren't yet attached to the payment-receipt email (`OutboundEmail` has no
  attachment field) — MD11 calls for this; recorded as a gap, not implemented this phase.
  `promo.usedCount` now increments only on a successful first-cycle capture (abandoned checkouts
  do not burn `maxUses`); a one-institute code still *locks* at checkout, with no release-lock
  (issue a new code for the next university). MD8's "redemption recorded on `Institute`" still
  isn't a dedicated ledger — viewing uses `PaymentRecord.promoCodeUsed`.
- **Open items blocking live (not test-mode) cutover only** — see MONETIZATION_PLAN.md M4's
  "Resolved design" section: whether an eNACH-authorized subscription's addon-funded
  authentication transaction captures synchronously (ask Razorpay's Relationship Manager); whether
  that same authentication transaction is itself subject to AFA on card/UPI rails at signup.

### M2 — Redesigned self-serve onboarding, payment, and DNS-unlock flow (2026-08-18)

*(Retroactively marked `DONE`: built and live-iterated across a run of same-day commits;
status doc update had lagged the actual work. Evidence gathered by re-inspecting the commits
and re-running the verification commands, not by re-doing the phase.)*

- **Core commit `378bb95`** (M2+M6 combined, advisor-reviewed twice per its message —
  pre-execution architecture and pre-commit gap review): tier-aware `InstituteOnboardingWizard`
  (Standard drops expected-range fields, goes straight into M4 checkout; Institution collects
  ranges, no payment, "we'll be in touch"); MD12 billing/tax block and MD10 email OTP
  (`institutePocEmailOtpService.ts`, rate-limited, log-only-without-credentials) added to both
  modes; `InstituteEnrolmentsPage` redesigned to tier × funnel-stage grouping with a
  set-price-and-approve action emailing a tokenized payment link; `InstituteFrozenDnsModal`
  built (non-dismissable, wraps `DnsVerificationChallenge`); idempotent shared
  provisioning/DNS-unlock functions (`instituteProvisioningService.ts`) called from both the
  webhook and the new authenticated `/institutes/me/dns-status` + `/me/verify-dns` routes,
  exempted from the `accessState` gate by exact route.
- **New test suite `apps/api/src/__tests__/m2/onboardingE2E.test.ts`** (4 tests) covers both of
  M2's plan-specified verification flows directly: `'Standard tier: self-serve start -> submit
  (no ranges) -> pay -> frozen-pending-dns -> DNS verify -> active'`, `'Institution tier:
  self-serve start -> submit (with ranges) -> admin prices it -> pay via same link ->
  frozen-pending-dns -> DNS verify -> active'`, plus the frozen-route-exemption and
  mid-payment-provisioning-retry cases. All passing as of this update (re-run below).
- **Live-verified for real, not just on port 5173** — the run of commits after `378bb95`
  (`72d7ba1` through `e419982`) are fixes found by exercising the deployed onboarding/checkout
  flow live: `f0f4e60`/`3c70d39` fixed a real production 503 (stale unique index on
  `Institute.emailDomains`), `0db18c0` flipped MSG91 mobile OTP from log-only to live sending,
  `4e0c61d` fixed a real OTP delivery bug against live MSG91, `af32f5a`/`4e26ee9` reworked the
  checkout layout and wired live tax preview against the real pricing endpoint, `e419982` (HEAD)
  fixed the Subscribe button in `InstituteOnboardingCheckout.tsx`. This is stronger evidence than
  the plan's literal "dev server, port 5173" criterion asks for — the flow was iterated against
  the actual deployed Render API and live third-party integrations (MSG91, Razorpay test mode)
  until it worked.
- Re-verified at update time: `npx tsc -p apps/api/tsconfig.build.json` clean;
  `pnpm --filter web build:check` clean (vite build, no tsc errors); full API suite
  **48 suites / 362 tests, all passing** (includes the M2 E2E suite above).
- Not yet done, correctly still open: M3 (institute-admin console, Billing page) — M2 only
  provisions the `institute-admin` user and unlocks `active`, it doesn't give them a dashboard
  beyond what already existed.

### M6 — Landing page pricing + FAQ section (2026-08-18)

*(Retroactively marked `DONE`, same batch as M2 above — same core commit, same re-verification.)*

- **Same commit `378bb95`**: landing page's pre-existing V2 pricing/FAQ section rewired so each
  tier's CTA (`LandingPage.tsx:407`, `TierCta`) navigates to `/enroll?tier=${tier.id}` instead of
  a "talk to us" popover — `InstituteEnrollLandingPage.tsx` (new) resolves the query param into
  the correctly-moded `InstituteOnboardingWizard`.
- **Both plan verification criteria satisfied by the M2 E2E suite**: the Standard-tier test
  exercises the Standard-mode CTA path end to end; the Institution-tier test submits with
  `requestedTier` set and asserts the row reaches the admin-priced state, matching
  `InstituteEnrolmentsPage`'s Institution/Awaiting Price bucket the plan's second criterion
  names. `24ae1ec` ("Registration numbers info help") is a same-track polish commit on the
  onboarding wizard's ID-format fields, confirming the CTA→wizard path was live-used after
  `378bb95`, not just built and left untouched.
- Prerequisite `PREMIUM_UX_PLAN.md` V0 was already `DONE` before this phase per the plan's
  stated prerequisite; visual coordination with V2 landing work (`8b7d389`, `6b4ea11`) predates
  and was reused by this phase rather than redone.
- Builds/tests: same green re-verification as M2 above (shared commit, shared suite run).

### M3 — Institute-admin dashboard, nav, and scoped user-management UI (2026-08-18)

- **Backend**: `institute-admin` widened onto every Master-Control-needed route with a real
  tenant pin, not just a role check — `users.ts` (`GET /`), `projects.ts` (closed a **pre-existing
  cross-tenant leak**: institute-admin previously fell through to an unscoped `{}` query),
  `applications.ts`, `viewOnly.ts`, `meetings.ts` (`/admin`), and `audit.ts` (rewritten off
  `adminGuard()` onto `authorize('admin', 'institute-admin')`, `parseFilters()` now tenant-pins
  non-admin callers). `admin.ts`'s `PATCH /users/:userId/role`, `DELETE /users/:userId`,
  `POST /users/add` widened with MD13-compliant guards in `adminService.ts`
  (`updateUserRole`/`deleteUser` gained `callerInstituteId`): institute-admin role changes are
  rejected with `400 USE_TRANSFER_FLOW` (must go through the M0 transfer flow, not a direct edit),
  admin-role grants/removals stay `403`-blocked to the global admin only. `billing.ts`'s
  `POST /checkout` widened (`instituteId` made optional with a manual presence check for the
  institute-admin-pinned case) and a new `PATCH /billing/details` route added (full MD12
  validation, GSTIN/state cross-check, `recurringCycleAmounts` recompute).
- **Frontend**: institute-admin nav entries, new `InstituteAdminDashboard`, `MasterControlPage`
  locked to no cross-institute picker for institute-admin, MD13 transfer-flow UI in
  `UserManagementModule`.
- **Tests**: 19 new tests (`__tests__/m3/instituteAdminConsole.test.ts`), 1 updated in
  `__tests__/m1/instituteAdminAccess.test.ts` (now correctly expects `400 USE_TRANSFER_FLOW`
  instead of `403` for an institute-admin attempting to grant institute-admin directly — the route
  is deliberately widened in M3, the service-layer guard is what blocks the transition).
- **Live-verified** against a real (locally-hosted) API pointed at the production database with a
  throwaway seeded institute-admin session, via Chrome browser automation — found and fixed a
  cluster of pages (`AddUserDialog`, Notification Rules, Term Plan, Eligibility Upload) that fired
  a wasted admin-only 403 and fell back to generic institute-name text for institute-admin viewers;
  landed separately in `89a26d8`, same day.
- Builds: `tsc -p apps/api/tsconfig.build.json` and `pnpm --filter web build:check` both green.

**Addendum — billing surface is being redesigned, not part of M3's own scope.** The plan's M3 text
did not call for a hosted billing portal, card management, or subscription cancellation; the
initial pass built a simple in-app `InstituteBillingPage` under the sidebar, which is being
replaced (see follow-up work, not yet landed) by a standalone new-tab billing page reachable from
the profile popover, matching the M2 checkout's visual language, with authentic Razorpay-backed
card/invoice/cancellation support. Track that follow-up here once it lands rather than folding it
retroactively into this entry.

### M3.1 — Billing portal redesign (2026-08-18)

- **Deletes** the M3 in-app `InstituteBillingPage.tsx` and its `/dashboard/institute-admin/billing`
  route/nav entry entirely — replaced by a standalone page at top-level `/billing` (outside
  `/dashboard/*`, no `AppLayout`/`Sidebar` chrome, same shell-free treatment as the M2 checkout it
  visually matches: 35% left branding column / 65% right management column, same cream/white
  palette and `Wordmark`). Opened in a new tab from an institute-admin-only "Billing" item added to
  `Sidebar.tsx`'s profile popover (both desktop and mobile blocks) with an external-link icon —
  never a nav-list item, per the locked design brief. `AuthGuard` on the route reads the same
  localStorage-backed session any same-origin tab already shares — no token in the URL. The
  design brief's "billing.colabhub.in" framing is a DNS/reverse-proxy concern outside this app; the
  route itself is a same-origin path (`/billing`), matching the explicit "no new DNS record and
  hosting" decision.
- **Razorpay capability corrections applied per the user's direct correction, not initial doc
  research**: `subscription_card_change` (Checkout.js) works on a healthy `active` subscription,
  not only failed/pending ones — the pencil-icon "Update card" action is unconditional. Confirmed
  no Razorpay concept of multiple payment methods on one subscription (one mandate, replace-only) —
  the portal deliberately has no "add payment method" affordance, a visible deviation from the
  hireme.so reference screenshots the brief was modeled on.
- **`institute.cardOnFile`** (`{ last4, network, type }`, `Institute.ts`) is the sole source of
  "current card" — captured from `payment.entity.card` on every successful charge
  (`webhookService.ts`'s `handleSubscriptionCharged`), never live-fetched: Razorpay has no
  "current card on a subscription" endpoint independent of a payment, and a card change on an
  `active` subscription fires no immediate charge (that auto-charge behavior is `pending`-state
  only, confirmed against Razorpay's docs), so the snapshot is honestly stale until the next real
  cycle charge — the UI says so rather than guessing a fresher value.
- **Cancellation is cycle-end only** (`cancel_at_cycle_end: 1`) — a locked product decision (full
  access continues through the already-paid cycle, matching Stripe/hireme.so convention). New
  `InstituteAccessState`/`InstituteBillingStatus` value `'cancelled'` and `Institute.cancelAtCycleEnd`
  flag added. `POST /billing/cancel` only ever records the *request* (sets `cancelAtCycleEnd`,
  calls Razorpay); a new `subscription.cancelled` webhook handler
  (`handleSubscriptionCancelled`) is the sole authority that flips `accessState`/`billingStatus` to
  `'cancelled'`, once Razorpay actually ends the subscription — avoids the route racing a webhook
  that arrives before its own response does. `middleware/auth.ts`'s access gate extended:
  `'cancelled'` blocks every route except billing (same exemption pattern as
  `suspended-non-payment`, new error code `INSTITUTE_SUBSCRIPTION_CANCELLED`).
- **`razorpayGateway.ts`** gained `fetchSubscriptionInvoices()` (GET
  `/subscriptions/:id/invoices`) and `cancelSubscription()` now takes an explicit
  `cancelAtCycleEnd` boolean (previously hardcoded to immediate/`0`). `GET /billing/invoices`
  joins Razorpay's own invoice `short_url` onto each `PaymentRecord` by `razorpayPaymentId`,
  best-effort (a live-API failure here is logged and swallowed, never breaks loading of our own
  authoritative invoice history — MD11's ledger stays the source of truth either way).
  `GET /billing/status` now also returns `cancelAtCycleEnd`, `cardOnFile`, `recurringCycleAmounts`,
  and the Razorpay public key id (safe to expose — Checkout.js needs it client-side for the
  card-change modal; it's the same key every Checkout.js integration on this site already embeds
  in page source).
- **Tests**: 2 new cases in `__tests__/m4/webhookService.test.ts` (card snapshot on charge,
  `subscription.cancelled` handler), 5 new cases in `__tests__/m4/billingRouteGating.test.ts`
  (`'cancelled'` state's billing-route exemption + block, `POST /billing/cancel`'s schedule/
  double-cancel/no-subscription paths) — full suite (51 suites, 397 tests) green.
- Builds: `tsc -p apps/api/tsconfig.build.json` and `pnpm --filter web build:check` both green.
- **Live-verified end-to-end post-deploy** against the real Render API and real (uncharged)
  Razorpay live-mode subscriptions, both tiers — checkout, Razorpay Checkout.js modal, DNS unlock,
  dashboard access, and every billing-portal section. Found and fixed one real bug in the process:
  `POST /billing/cancel` 500'd on a live Razorpay rejection (never-authenticated test subscription);
  now returns a clean `502 RAZORPAY_CANCEL_FAILED` with nothing persisted, so a retry is always
  safe. Not exercised: card-replace on a subscription that has completed a real first charge (would
  require actually paying for a subscription — out of scope for this pass, flagged rather than
  claimed).

### M5 — Global-admin promo-code management panel (2026-08-19)

- **Backend**: `routes/promoCodes.ts`, mounted at `/api/v1/promo-codes` — `GET /` (list), `POST /`
  (create), `PATCH /:id` (active toggle), `GET /:id/redemptions`. Deliberately **admin-only**, not
  MD7-widened to institute-admin — same reasoning as `terms.ts`'s `/project-types`: promo codes are
  a platform-wide pricing lever, not per-institute data.
- **Redemptions are reconstructed from `PaymentRecord.promoCodeUsed` (`status: 'success'` only).**
  `usedCount` is the same definition (successful first-cycle payments), so the admin "redeemed"
  figure matches this list. Joined against `Institute` for a display name.
- **Flat discounts accept rupees client-side, stored as integer paise** (`Math.round(value * 100)`
  server-side) — same convention as `institutes.ts`'s `adminSetPriceRupees`. Percent discounts
  validated `<= 100` at creation (zod `.refine`); duplicate codes (case-insensitive, via
  `PromoCode.code`'s uppercase-normalizing setter from M0) return a clean `409 PROMO_CODE_EXISTS`
  instead of a raw Mongo duplicate-key 500.
- **Frontend**: new `PromoCodesPage.tsx` at `/dashboard/admin/promo-codes` — list with active
  toggle (`Switch`, immediate PATCH), create modal (code/discount-type/value/max-uses/expiry/tier
  restriction), redemptions modal. Added to the admin-only nav (`ROLE_NAVIGATION.admin`, not
  `institute-admin`'s list) with a new `Percent` icon registered in `Icons.tsx`/`Sidebar.tsx`'s
  icon map.
- New test suite `apps/api/src/__tests__/m5/promoCodes.test.ts` (7 tests, all passing): percent
  cap rejection, flat rupees→paise conversion, duplicate-code 409, list + toggle, redemption
  reconstruction (ignores a `pending` `PaymentRecord`, confirmed via a second same-code record left
  `pending`), institute-admin gets 403 on every route, 404 on a nonexistent code for both
  toggle and redemptions. `p8/viewOnlyGuard.test.ts`'s router-inventory allowlist updated with the
  new mount (no ALLOWLIST entries needed — every route is `authenticate + authorize('admin')`, so
  view-only/institute-admin already 403 without a special case).
- `tsc -p apps/api/tsconfig.build.json` green; `pnpm --filter web build:check` green. Full API
  suite: **52 suites / 414 tests, all passing** — zero regressions.
- **Live-verified on port 5173** (per `CLAUDE.md`: API changes committed and pushed to Render
  first — deploy confirmed live via polling `/api/v1/promo-codes` for a 401 instead of 404 —
  before verifying), local API (`tsx watch`, already-running instance, hot-reloaded the new route)
  against the production database, dev-login-minted real global-admin session, via Chrome browser
  automation: created a real promo code end-to-end (toast, list row, correct discount/redemption-
  count display), active↔inactive toggle both directions, redemptions modal empty state, light and
  dark theme both correct, `__viewport.html` at 390/768/1024/1440 — no horizontal overflow, mobile
  card layout stacks cleanly (icon-only "+ New Code" in the header, "View redemptions" + toggle
  below the code/badge row). Throwaway promo code deleted from the production DB afterward (0
  leftover `PromoCode` docs confirmed) via a one-off script, itself deleted post-run.

### M7 — Platform hygiene: AuditLog retention + MoM file streaming (2026-08-19)

- **AuditLog indexes consolidated 5 → 4**, checked against `auditService.ts`'s `buildAuditQuery` /
  `routes/audit.ts`'s `parseFilters` (the audit viewer's real query shapes) rather than reviewed in
  isolation. Dropped `{entity,entityId,createdAt}` (`entityId` is never a query filter anywhere in
  the app, and the index couldn't have served an `entity`-filtered `createdAt`-sorted query anyway
  once `entityId` was left unconstrained) and `{termId,createdAt}` (`termId` is parsed by the API
  but no frontend caller — `SystemAuditLogsModule.tsx` — ever sends it). Kept
  `{instituteId,createdAt}` (the default per-institute Master Control view) and
  `{'actor.userId',createdAt}` (an exact-match field, unlike the unindexable free-text `actorEmail`
  regex). Added a slim `{entity:1}` so `getAuditFacets()`'s `distinct('entity')` stays a
  DISTINCT_SCAN instead of degrading to a collection scan once the 3-field index was gone — an
  advisor catch mid-implementation (see below).
- **3-year TTL added to the existing `{createdAt:-1}` index** (`AUDIT_LOG_RETENTION_SECONDS`,
  `models/AuditLog.ts`) — a native Mongo TTL rather than a scheduled purge job, since audit rows
  need no per-institute-configurable window the way `Notification`'s D23 retention does. Verified
  live against production before pushing: oldest row was 31 days old (627 total rows), nowhere
  near 3 years — confirmed via a one-off script, deleted post-run.
- **`audit()` gained a 20KB size guard** on `before`/`after` (`capAuditDiff`,
  `services/auditService.ts`) — oversized payloads are replaced with
  `{truncated:true, originalBytes, preview}` rather than stored whole. 20KB is generous headroom
  over the ~1KB/write baseline `docs/FUTURE_PLANS.md`'s now-removed entry measured, comfortably
  covering every real `.toJSON()` snapshot call site (SystemConfig, ProjectType, Term/TermTrack,
  Window).
- **Index changes don't self-apply in production — Mongoose's `autoIndex` only ever creates
  missing indexes, never drops or alters one** (an advisor catch before this was pushed).
  `config/ensureIndexes.ts` (pre-existing mechanism, built for the Institute `emailDomains` fix)
  extended with two new managed entries: `auditlogs.createdAt_-1` gets `expireAfterSeconds` added
  via drop+recreate under the same name (kept as descending, not flipped to ascending, specifically
  so the name doesn't change and collide-free reconciliation stays possible), and a
  `STALE_INDEXES` list drops the two removed indexes by name if still present. Deployed and
  verified against the live collection: `db.auditlogs.getIndexes()` showed the new
  `createdAt_-1` (TTL, 94608000s) present and both stale indexes gone.
- **Post-deploy anomaly found and fixed same-day**: the live collection also carried a
  `createdAt_1` (ascending) TTL index untraceable to any schema declaration in this codebase's
  history — a faithful local reproduction of the real autoIndex/reconciliation race (mongoose's
  fire-and-forget `model.init()` per `connection.js`, racing the explicit `ensureManagedIndexes()`
  call) converges correctly with no phantom index, ruling out this deploy's own code as the cause;
  most likely an untracked manual/exploratory leftover from earlier development. Harmless either
  way (redundant with the real TTL index, same retention value) but dropped via the same
  `STALE_INDEXES` mechanism rather than left unexplained — re-verified live post-redeploy:
  exactly the 4 intended indexes plus `_id_` remain.
- **`GET /meetings/:id/mom/file` now streams from R2 instead of buffering the full PDF into
  memory.** `StorageService.getObjectStream()` (new) returns the R2 SDK's `Body` directly as a
  `Readable` rather than calling `.transformToByteArray()`; `meetingService.ts`'s
  `getMomFileForUser` returns `{stream, contentType, contentLength, filename}`. Every
  auth/participant/existence check still runs to completion before any byte is read (no relaxation
  of D28/Phase 10's server-authenticated-pipeline design — no presigned-URL bypass introduced).
  Route piped via `stream/promises`' `pipeline` (not a manual `.pipe()` + one-sided error
  listener, an advisor catch) so a failure on either end — an R2 hiccup mid-transfer or a client
  disconnect — destroys both streams instead of leaking the R2 connection; a post-headers-sent
  failure destroys the connection rather than attempting a second JSON response.
- New test suites: `__tests__/m7/auditRetention.test.ts` (4 tests — schema-level index shape +
  size-guard behavior), `__tests__/m7/auditIndexReconciliation.test.ts` (4 tests — proves the
  *live* collection reconciles correctly, including the phantom-index cleanup, mirroring
  `__tests__/config/ensureIndexes.test.ts`'s existing pattern for the Institute fix),
  `__tests__/m7/momFileStream.test.ts` (4 tests — service-level stream behavior + a route-level
  supertest proving real bytes pipe through correctly). Both items removed from
  `docs/FUTURE_PLANS.md`.
- `tsc -p apps/api/tsconfig.build.json` green; `pnpm --filter web build:check` green (backend-only
  phase, no web changes). Full API suite: **55 suites / 427 tests, all passing** — zero
  regressions.
- **Advisor consulted once**, before pushing (not one of the plan's mandatory M0/M4/M8
  checkpoints, but warranted given the storage-streaming and production-index-mutation surface) —
  caught three real issues before they shipped: index changes don't self-apply (the
  `ensureIndexes.ts` extension above), the entity-filter regression from dropping the 3-field
  index (the new `{entity:1}` index above), and the stream-cleanup gap (the `pipeline()` fix
  above). Also flagged the TTL's destructive-by-design nature for explicit user confirmation
  before pushing, done via `AskUserQuestion` — approved.
- **Live-verified via direct DB queries** (no UI surface — backend-only phase): production
  `auditlogs` index state confirmed twice (post-first-deploy, then again post-phantom-index-fix
  redeploy) via a one-off script reading `db.auditlogs.getIndexes()`, each deleted after use;
  MoM streaming's correctness rests on the route-level supertest (real bytes piped through a real
  HTTP response) rather than a live production download, since exercising that would require
  throwaway meeting/group/project fixtures disproportionate to a change already covered end-to-end
  by an automated test.

### M3.2 — Post-payment DNS verification moves into the dashboard (2026-08-19)

- **Deviation from MD3's original mechanics, product-directed.** The plan had the paid self-serve
  POC verify DNS on the public, unauthenticated onboarding-token page
  (`DnsVerificationChallenge.tsx`, driven by `/institutes/onboarding/:token/verify-dns`). Per the
  user's explicit instruction, that page now redirects a `frozen-pending-dns` self-serve institute
  to a "Payment received — sign in to continue" screen (`InstituteOnboardingPage.tsx`) instead of
  showing the challenge; DNS verification happens post-login, in the already-existing
  `InstituteFrozenDnsModal` (`/institutes/me/dns-status`, `/institutes/me/verify-dns`) — both routes
  and the modal itself predate this change and were not modified. Identical treatment for Standard
  and Institution tier.
- **The legacy pre-payment DNS gate is untouched.** `InstituteOnboardingPage.tsx`'s
  `isLegacyPrePaymentDnsGate` branch (admin-generated links with `requireDnsVerification=true` but
  no `requestedTier` — pre-M2, no payment, no institute-admin account to sign into) still renders
  `DnsVerificationChallenge` on the public page, since there is no dashboard to redirect to for that
  path.
- **Login works via direct email match, not domain-list approval**: `provisionInstituteOnFirstPayment`
  (`instituteProvisioningService.ts`) creates the institute-admin `User` row with
  `email: pointOfContact.email` at payment-success time, before the POC ever signs in.
  `checkUserAuthorization` (`authService.ts`) resolves login by `User.findOne({ email })` first —
  domain-approval-list logic only applies to brand-new users with no `User` row at all. So the POC
  reaching the dashboard depends only on signing in with the exact Google account matching
  `pointOfContact.email`, not on any domain-matching rule. Verified by reading both files; not
  re-verified live in a browser this pass (would require completing a real Google OAuth login for a
  freshly-provisioned test account).
- **`AppLayout.tsx` frozen shell rebuilt** so Sign Out is actually reachable while frozen — the prior
  design rendered `InstituteFrozenDnsModal` as a `fixed inset-0 z-[100]` overlay on top of a fully
  mounted Sidebar+dashboard, which looked like "visually present but inert" but in practice made the
  Sidebar's profile-popover Sign Out unclickable (the overlay's backdrop covers the full viewport).
  Now, while `accessState === 'frozen-pending-dns'`, the dashboard shell (Sidebar, page content) does
  not mount at all — instead a minimal shell renders just the modal plus a standalone, always-visible
  Sign Out button (`useAuthStore(state => state.logout)`, same store Sidebar's own Sign Out uses).
  Mirrors the pattern the same file already used for `needsOnboarding`'s shell replacement.
- **Resume-link copy added** (backend email unchanged — `enrollment.resume-link` already fired on
  submit success, `institutes.ts` ~line 1034, for both tiers): a line naming the POC's actual email
  address was added to the Institution tier's "Thanks — your request is in review" screen
  (`InstituteOnboardingPage.tsx`) and to the Standard tier's checkout page, near the contact block
  (`InstituteOnboardingCheckout.tsx`) — Standard never lands on the review screen, so it needed its
  own copy.
- Builds: `pnpm --filter web build:check` green (no backend changes this phase).
- **Live-verified in a browser** (dev server, real production DB via throwaway seed rows): the
  "Payment received — sign in" screen (flipping a test institute's `accessState` to
  `frozen-pending-dns`), the resume-link copy on both the Standard checkout page and the
  Institution "in review" screen, and the new `AppLayout.tsx` frozen shell — confirmed no Sidebar
  mounts while frozen and that the standalone Sign Out button actually logs out and redirects to
  `/login`. User completed their own manual review of the underlying M3.1/M3.2 test data after this
  pass; all throwaway institutes, their PaymentRecords/SystemConfig/User rows, and the seeding
  script were deleted on their confirmation (2026-08-19) — nothing test-related remains in the
  database. Not verified: a real Google OAuth login for a freshly-provisioned POC account (would
  require an actual Google account at a disposable test domain).

### lockout-export — 7-day desk, 1-month hold, honor-period continuation (2026-08-20)

Deltas vs `MONETIZATION_PLAN.md` as originally written (MD2/MD4 in that file were amended in the
same pass so the plan and this log match what shipped):

- **Retention 90 → 30 days.** `DATA_RETENTION_MS` is 30 days. Academic purge still keeps invoices
  and audit. Email/legal copy no longer says 90 days or “download from billing”.
- **7-day billing desk.** `billingDeskEndsAt` / `BILLING_DESK_MS`. Institute-admin billing access
  after lockout is **not** unlimited (MD2 amended). After the desk, billing 403s except webhook;
  global admin can still send `/resume/:token` and grant a 48h export until purge.
- **No self-serve locked checkout; no JSON dump.** `GET /billing/export` removed. Authenticated
  `POST /billing/checkout` is blocked when locked unless honor-period continuation. Resume is the
  admin-issued token only.
- **Request / approve resume + export.** `POST /billing/request-resume` and `request-export` during
  the desk. Enrolments: approve/dismiss resume, grant/dismiss export (48h `exportGrantExpiresAt`),
  send-resume-link for the full hold. Export grant = Control Panel Exports only, no sidebar.
- **Honor-period Keep subscription.** Razorpay cannot uncancel. `createContinuationCheckout` makes
  a **new** sub with `start_at = max(oldEnd, now+5min)` and no addon. Stored on
  `continuationSubscriptionId` until Autopay auth; then `formerRazorpaySubscriptionIds`,
  `razorpaySubscriptionId` = NEW, `cancelAtCycleEnd` cleared. Old `subscription.cancelled` is a
  no-op. Access stays active across a `CONTINUATION_SKEW_MS` (6h) hole; first plan-charge fail is
  MD4 overdue, not cancelled.
- **Digest removed.** `notification-digest` job gone; `emailMode` ignored. Forced routing:
  OTP/resume/payment links email-only; billing failures email+in-app locked on; academic events
  in-app only by default. Notification Channels UI is grouped human labels, no raw keys, Resend
  volume chip kept.
- **Legal processors.** Privacy §12 now lists Razorpay, MSG91, TRAI DLT (not a vendor), Cloudflare
  Turnstile + R2. No Supabase. No Sentry as live.
- **Enrolments rebuilt** as an ops console (inbox, stages including overdue/locked/purged, DNS
  bypass until first `active` via `firstActivatedAt`).
- **Exports hub** expanded (students/faculty/groups/projects/applications/windows + roster/marks/
  panels). Audit CSV stays on Master Control.
- Tests: desk/request flags, JSON export 404, continuation auth + former-id cancelled no-op,
  `getEffectiveAccessState` skew gap, digest ignored. `tsc -p apps/api/tsconfig.build.json` green;
  web `tsc --project tsconfig.build.json` green.
- **Visual check on 5173:** commit/push API to Render first (Google auth + this backend).

### M8 — Security hardening & review pass (DONE — 2026-08-20)

**Advisor (Opus 5) consulted three times** (pre-pass framing, post-fix review, pre-DONE checkpoint
per the plan's mandatory M8 gate). All three passes agreed this is a real, useful verification pass;
the third pass's residual gaps (tightened overstatements below, one more targeted check) are now
closed — see the closing paragraph for what's left.

**`security-review` skill ambiguity, resolved explicitly:** the skill was invoked at the start of
this pass; its own git sub-commands returned empty output in this session's rendering context (no
diff, no commit list — a harness quirk, not an empty repo). Rather than re-invoke it against a
clean `cdbd01b~1..HEAD` range, the advisor's own guidance was to substitute a manual file-by-file
read+trace instead, on the grounds that for this kind of access-control review the finding is a
specific line and a summarizing sub-agent pass tends to lose it. That substitution is what actually
happened for the entire surface listed below — the skill's automated report was never produced, and
that is a deliberate choice, not an oversight.

**Surface actually covered this pass** (manual read + trace, not delegated — the advisor's explicit
guidance for this kind of review): `middleware/auth.ts`'s billing/export/frozen-DNS `accessState`
exemptions; the `/resume/:token` flow end to end (`billingLifecycle.ts`, `routes/institutes.ts`'s
admin resume/export/dns-bypass routes, `routes/billing.ts`'s public resume routes,
`BillingResumePage.tsx`); `routes/exports.ts` / `exportService.ts` tenant scoping for the new
institute-wide packs; `checkoutService.ts` (including the continuation/honor-period path) and
`webhookService.ts` (including former/continuation-subscription id resolution); `channelPolicy.ts` +
`notificationService.ts` server-side channel enforcement; `templates.ts`'s new templates (HTML
escaping); `routes/admin.ts`'s notification-channels scoping; `routes/auth.ts`'s new `/me`/`/google`
response fields; webhook HMAC verification (`razorpayGateway.ts`) and raw-body route ordering
(`app.ts`).

**Real finding — fixed, with a regression test:** `isContinuationPendingAuth`
(`billingLifecycle.ts`) checked only `!!institute.continuationSubscriptionId`, not whether the
institute was actually locked out. An abandoned "Keep subscription" attempt (continuation checkout
created, Autopay never authorized before the honor period's wait cap expired) left
`continuationSubscriptionId` stale-set even after `beginAccessLockout` ran — and since
`POST /billing/checkout` / `createContinuationCheckout` gate on
`isHonorPeriod(institute) || isContinuationPendingAuth(institute)`, a locked-out institute-admin
(reachable during the 7-day billing desk) could resume billing through the ordinary authenticated
checkout route, bypassing the "no self-serve checkout after lockout — only the admin-issued
`/resume/:token`" rule (MD2 amended). Fixed: `isContinuationPendingAuth` now also checks
`!isLockedOut(institute)`; `beginAccessLockout` now clears the stale `continuationSubscriptionId`/
`continuationStartsAt` fields so they don't linger past lockout. New test in
`__tests__/m4/billingLifecycle.test.ts` covers both the locked (rejected) and still-honoring
(accepted) cases. Verified the fix doesn't affect brand-new-institute onboarding checkout (that path
never has `continuationSubscriptionId` set, so the added `isLockedOut` check is never reached there).

**Test-suite hygiene found and fixed, not a code vulnerability but material to trust in "tests
green" evidence going forward:** this machine's `apps/api/.env` carries a live `RESEND_API_KEY` for
manual verification. `__tests__/setup.ts` never overrode it, and `dotenv.config()`
(`config/environment.ts`) only fills in *missing* `process.env` keys — so every `npm test` run on
this machine was silently placing real Resend API calls instead of exercising the log-only email
adapter path, until this pass. This explained the bulk of a 22-test-failure regression the
uncommitted `cdbd01b` diff appeared to have (502s from real network calls timing out/failing in this
sandbox, not application bugs). Fixed by explicitly `delete`-ing `RESEND_API_KEY`/`MSG91_AUTH_KEY`/
`MSG91_TEMPLATE_ID`/`MSG91_SENDER_ID`/`TURNSTILE_SECRET` in `setup.ts` regardless of local `.env`
contents, so the suite is hermetic on every machine. **User should be aware this key is live in
`.env`** — worth confirming it's the intended local-dev key, not an accidental production one.

**Six stale tests reconciled against `cdbd01b`'s intentional behavior changes** (not bugs — the
tests simply predated the redesign): (1) `p0/foundation.test.ts`'s notification-skeleton test
asserted `system.test` emails by default — `channelPolicy.ts`'s new default is in-app-only for any
unlisted template key (Resend-thrifty redesign); updated to assert no email row, matching intent.
(2) `g9/notificationInstituteScoping.test.ts` asserted a channel-matrix response shape missing the
new `lockInApp`/`lockEmail` flags the redesign added for the frontend's "locked" chips; updated to
include them. (3) `m4/checkoutService.test.ts`'s resume test called `createCheckout` without
`viaResumeToken: true` — exactly the parameter the fixed finding above depends on; updated to pass
it, matching the real `/resume/:token` route's call. (4)/(5) `m2/onboardingE2E.test.ts` and
`m3/instituteAdminConsole.test.ts` both mock `razorpayGateway.ts` by wholesale replacement instead of
spreading `jest.requireActual(...)` first (the pattern `m4/checkoutService.test.ts` already uses
correctly) — losing `isRazorpayBillable`/`RAZORPAY_MIN_AMOUNT_PAISE`/`UNLIMITED_PROMO_HOLD_SECONDS`,
which `checkoutService.ts` calls directly (not through `getRazorpayGateway()`); fixed to spread
`actual` in both files. (6) `onboardingE2E.test.ts` also asserted a payment-receipt notification by
`email` field — `channelPolicy.ts`'s `RECEIPT_OPT_IN_EMAIL` now makes `billing.payment-succeeded`
in-app-only by default (no extra Resend email unless opted in, per the plan); updated to query the
in-app record instead. (7) `p8/viewOnlyGuard.test.ts`'s route-inventory allowlist was missing two
genuinely-new, deliberately-unauthenticated routes (`POST /institutes/onboarding/:token/checkout/confirm`,
`POST /billing/resume/:token` — both token-scoped, not session-scoped, same trust model as their
already-allowlisted siblings); added both.

**Result: full API suite 57 suites / 465 tests, all passing** (from 22 failures / 9 suites before
this pass), confirmed on two consecutive runs. `tsc -p apps/api/tsconfig.build.json` and
`pnpm --filter web build:check` both green.

**M8 checklist items explicitly verified this pass** (advisor's second-pass follow-ups, all
confirmed adequate — no fix needed):
- `getInstituteByIdCached`'s underlying `getResolvableInstitutes()` does a plain unprojected
  `Institute.find(...)` — the new lockout/continuation fields the middleware gate reads
  (`isLockedOut`/`isBillingDeskOpen`/`isExportGrantActive`) are never silently missing from the
  cached document.
- Webhook tampered-signature and replayed-event-id cases are both already covered by passing tests
  (`m4/webhookService.test.ts`: "rejects a webhook with an invalid signature", "dedupes a redelivered
  event by X-Razorpay-Event-Id — second delivery is a no-op") — satisfies the plan's "manual
  confirmation" verification criterion.
- `POST /billing/request-resume` and `/request-export` have no per-route limiter, but the global
  `userRateLimiter` (`app.ts`) applies to them — only `/billing/webhook` is exempted
  (`middleware/userRateLimit.ts`).
- New free-text fields in `routes/institutes.ts` and `routes/billing.ts` all carry `.max(...)` caps
  except `turnstileToken` (opaque, server-verified against Cloudflare, never stored/rendered) and
  `instituteId` (ObjectId, bounded by `.findById()` semantics) — neither is a real gap.
- All five `beginAccessLockout(...)` call sites (`billing.ts` POST /cancel immediate-lockout branch,
  `webhookService.ts`'s `handleSubscriptionCompleted` and `handleSubscriptionCancelled`,
  `gracePeriodJob.ts`'s `runGracePeriodExpiryCheck` and `runScheduledCancelExpiry`) already call
  `audit()` for the lockout transition itself; the continuation-field clearing this pass added to
  `beginAccessLockout` is a subordinate cleanup within that already-audited mutation, not a separate
  one needing its own entry. **Known limitation** (not a vulnerability, per third advisor pass): the
  `after` snapshots at those five sites don't include the cleared `continuationSubscriptionId`/
  `continuationStartsAt` fields, so an auditor reading the log alone can't tell a stale continuation
  was discarded during that lockout — visible in the DB state, not in the audit trail.

**Second half of this pass — the items above were left explicitly open; all now covered:**
- **Frontend billing/lockout shells — two different depths of check, not all "read for
  correctness".** Fully read and traced: `InstituteBillingLockout.tsx`, `AppLayout.tsx`'s frozen/
  locked shells, `BillingPortalPage.tsx`. Confirmed presentation-only, server gate is the real
  boundary (own comments say so, and `middleware/auth.ts` independently enforces every state this UI
  reacts to) — no client-side-only access-control gap; per the codebase's own convention (React
  escapes by default, client-side authorization checks are advisory only), that's the right depth for
  a presentation layer. `Sidebar.tsx`, `InstituteEnrolmentsPage.tsx`, `NotificationChannelsPage.tsx`,
  and `ExportsPage.tsx` were **not** read line-by-line this pass — they only got the
  `dangerouslySetInnerHTML` sweep below. `ExportsPage.tsx` did get one targeted follow-up (next
  bullet) because it's the newest, least-covered access path.
- **`ExportsPage.tsx` grant-only render path, specifically checked** (advisor's third-pass follow-up):
  a locked institute-admin with an active export grant lands on
  `/dashboard/admin/control/exports`, which mounts inside `ControlPanel` →
  `ControlPanelRoutes`. That wrapper calls `useActiveInstitutes(scope.isAdminScope)` on every mount
  regardless of which sub-route is active — the concern was whether this fires an extra, 403-doomed
  request for a locked institute-admin, producing a broken/half-populated console instead of the
  intended exports-only view. Traced `useInstituteScope()`: `isAdminScope` is `user.role === 'admin'`
  (the platform role), and institute billing lockout only ever applies to `institute-admin`, a
  different role — so for every reachable locked+export-granted user, `isAdminScope` is `false`,
  `useActiveInstitutes(false)` passes `enabled: false` and never fires, and `scope.instituteId`
  resolves synchronously from the session (`user.instituteId`), skipping the loading/picker branch
  entirely. `ExportsPage` is the only component that mounts. No extra request, no partial console —
  confirmed clean.
- `dangerouslySetInnerHTML` sweep (separate, shallower check than the above) already run earlier this
  pass across every page under `pages/admin`, `pages/legal`, `pages/billing`, `ExportsPage.tsx`, and
  the two shell components — zero matches, no HTML-injection surface.
- **PCI scope independently re-verified**, not just relied on M4's original evidence: grepped every
  billing page for a raw `<input>` — the only one found is `BillingPortalPage.tsx`'s generic `Field`
  (legal name/GSTIN/address text fields for `PATCH /billing/details`, not a card field). Every card
  interaction (`BillingPortalPage.tsx`'s card-change, `BillingResumePage.tsx`'s resume payment) opens
  `new Razorpay({...})` — Checkout.js's own hosted widget — never a custom card form. No PAN/CVV
  field exists anywhere in the app.
- **Legal pages fact-checked against the shipped code**, section by section: `PrivacyPolicyPage.tsx`
  §11/§12 (7-day desk, 1-month hold, 48h export grant, processor list) and
  `CancellationPolicyPage.tsx`/`TermsOfServicePage.tsx`/`RefundPolicyPage.tsx`'s 2-day grace/
  cycle-end lockout/honor-period Keep-subscription/no-self-serve-after-lockout language all match
  what the code actually does — including "no self-serve checkout after lockout," which is the
  exact claim this pass's fix (`isContinuationPendingAuth`) made true; before that fix, the abandoned-
  continuation edge case would have made this specific legal claim false.
- **`gracePeriodJob.ts`'s purge path reviewed in full**: `runBillingDataRetentionPurge`'s candidate
  query (`dataRetentionEndsAt <= now`, plus two fallback branches anchored to `gracePeriodEndsAt`/
  `accessSuspendedAt` for institutes predating the field) is correctly scoped and idempotent —
  `dataPurgedAt: {$exists:false}` in the query plus `purgeInstituteAcademicData`'s own early-return
  double-guard against re-purging. Confirmed a real resume (`clearAccessLockout`, called on the
  webhook's `isResume` branch) clears every field the purge query keys off, so a restored institute
  can never match a stale purge candidacy. `worker/jobs.ts` schedules it daily at 3:20am, offset from
  the 3am notification-retention purge; grace-period/scheduled-cancel expiry run every 15 minutes
  (fine-grained against the 2-day grace window); renewal reminders and cycle-end warnings daily at
  9am — all five jobs correctly registered, no scheduling gap found.
- ~~Log-only secret logging~~ **Resolved this pass, per the user's explicit decision** (asked, not
  assumed): `emailAdapter.ts`'s `LogOnlyEmailAdapter` and `smsOtpAdapter.ts`'s equivalent now only
  log the email body / SMS OTP code when `config.NODE_ENV !== 'production'` — a `to=`-only line still
  logs in production so an operator can see a send was attempted, but the secret itself (OTP code,
  billing resume link) never lands in production logs even if `RESEND_API_KEY`/MSG91 credentials are
  ever accidentally unset there.
- ~~`digestService.ts` dead code~~ **Resolved this pass, per the user's explicit decision**: deleted
  `digestService.ts`, the `digest.daily` template (`templates.ts`), and the now-redundant
  `!== 'digest.daily'` filters it required in `routes/admin.ts`, `routes/institutes.ts`, and
  `NotificationChannelsPage.tsx`. `Notification.ts`'s `'digest-pending'/'digest-claimed'` status enum
  values are left in place (harmless dead schema states, not a correctness/security issue, and a
  schema-enum change wasn't part of what was asked — flagged here for a future pass, not fixed).
- A `MongoServerError: E11000 ... institutes index: emailDomains_1 dup key: { emailDomains: undefined }`
  appeared once across ~4 full-suite runs and did not recur; read as parallel-worker test-fixture
  collision (institutes created without `emailDomains` racing a partial-unique index across worker
  processes sharing one MongoDB Memory Server), not chased further. Worth a second look if it
  recurs.
**Separately, a JWT dev-tooling question the user raised mid-pass** (not a code change, recorded for
completeness): `scripts/dev-login.ts` mints a session token from local `.env` secrets for
paste-into-`localStorage` visual testing, bypassing Google OAuth. Verified this is CLI-only (no HTTP
route exists), HS256/symmetric signing (`jwtService.ts`, default `jsonwebtoken` algorithm, no
override), and the script's own docstring warns never to run it against a deployed API's secrets —
a considered dev-only design, not an accidental bypass. The one residual risk (local and production
`JWT_SECRET`/`JWT_REFRESH_SECRET` being distinct is a *documented convention*, not something this
pass verified against the actual production values) is an open decision for the user: rotate the
production secrets now for certainty, or explicitly accept the convention. **Resolved by the user**:
explicitly deferred — accepts the documented convention for now, will rotate later on their own
schedule. Not an engineering default; recorded as the user's call per above.

**Two more real bugs found and fixed during the user's own post-deploy click-through** (not part of
the original security surface, but found while exercising the exports feature this pass covered —
recorded here since the fix touches the same files):
- `exportService.ts`'s `buildGroupRows` populated `'assignedProjectId projectId'` /
  `'assignedFacultyId facultyId'` — `projectId`/`facultyId` are plain (non-populatable) virtual
  aliases on `Group`, so Mongoose threw a `StrictPopulateError` (500) on every groups export, for
  every role. Fixed to populate only the real paths (`assignedProjectId`/`assignedFacultyId`); the
  virtuals still resolve correctly off them for the existing `?? ` fallback.
- Every Control Panel sub-page except `ControlPanelHome` (`ManageWindowsPage`, `PanelsPage`,
  `ExtensionApprovalsPage`, `ExportsPage`, `AnalyticsPage`, `GradeReleasePage`) was missing the admin
  institute switcher — `useInstituteScope()`'s admin selection auto-picks the *first* institute in
  the admin's list with no visible indicator and no way to change it once inside any sub-page. Backend
  scoping (`/terms`, `/application-phase/extension-requests`, `/exports/*`) was independently verified
  to already honor `?instituteId=` correctly for admin — this was purely a missing frontend control,
  not a scoping bug. Explains all three of the user's reported global-admin symptoms (no visible
  university, empty track list, empty institute-wide exports) as one root cause: whichever institute
  auto-picked first likely wasn't the one with real data. Fixed by adding the same `InstituteSelect`
  header switcher `ControlPanelHome` already had to all six pages, plus a `selectedTrackId` reset on
  institute change in the three pages with a track picker — without it, switching institute leaves a
  stale, wrong-institute track id selected with its export buttons still enabled (admin's
  `requireTrackInInstitute` check is a deliberate no-op for `role === 'admin'`, GD8, so nothing else
  would catch this before an accidental cross-institute export).
- `exportFilename(kind, extra, format)` → `exportFilename(instituteLabel, kind, extra, format)`, per
  the user's explicit request: filenames now read `{university}-{export-name}[-{code}]-{date}.{format}`
  instead of just `{export-name}[-{code}]-{date}`. Institute label resolved via the existing 60s-cached
  `getInstituteByIdCached` (institute-wide packs) or via the track's own institute
  (`getInstituteIdForTrack`, track-scoped packs — needed since admin's track routes don't otherwise
  carry an institute id).
- Full API suite re-run after these fixes: still 57/465 green. `tsc`/`build:check` both green.
- Commit `6197163`, on top of `f521735`/`dab9979`/`e0a8ff2`.

**One more round found during the user's own click-through, after `6197163` was deployed and exports
confirmed working:** the admin institute picker reset on *every* Control Panel navigation, not just on
leaving the page — traced to `AppLayout`'s route-transition animation being keyed on the exact
`location.pathname` (`key={location.pathname}`), which remounts the whole matched subtree (including
`InstituteScopeProvider`'s in-memory selection) on every click, not only when leaving the page family.
Fixed by backing the provider's selection with `sessionStorage`, namespaced per page family via a
`storageKey` prop at all four mount sites (`control`, `term-plan`, `eligibility-upload`,
`notification-channels`); `useDefaultInstituteSelection` also now re-defaults when the *stored*
selection no longer appears in the fetched institute list (e.g. suspended/rejected since it was
picked), closing the "stale id survives forever" gap the persistence change would otherwise have
opened. Deliberate, disclosed behavior change: an admin's pick now also survives leaving and returning
to the same page within a tab session (previously written to always re-default) — flagged to the user
rather than left as a silent side effect. Commit `cf531b8`, web-only (no API changes, no redeploy
needed) — verified by the user directly against the local dev server on port 5173, confirming the
picker survives Control Panel sub-navigation, tracks/institute-wide packs resolve correctly once the
right institute is selected, and the groups export (fixed in `6197163`, already deployed and
independently confirmed working by the user before this round) downloads correctly.

**Visual verification: done, by the user directly** (browser-automation tooling was unavailable this
session) — the user confirmed the full click-through against the deployed API + local port-5173
frontend: groups export works, institute-wide packs work, the admin institute switcher is present and
now persists across Control Panel navigation.

**The one item left genuinely open, accepted rather than blocking:** the one-off `emailDomains_1`
dup-key error (above) never recurred across the runs this session did, but "never recurred in ~6 runs"
isn't the same as "understood" — worth one more look if it shows up again, not chased further this
pass. Not blocking DONE — it was a test-run-only observation (parallel MongoDB Memory Server workers),
never something that reached production.

Every other M8 checklist item — webhook signature/replay, PCI scope, rate limiting, length caps, audit
coverage, cache-projection safety, frontend shells (including the exports grant-only path), legal-page
accuracy, the purge path and job scheduling, the `security-review` skill substitution, the
log-only-logging/dead-code decisions, the JWT-rotation decision, the groups-export bug, the
institute-switcher gap, and the picker-persistence bug found during the user's own verification pass —
is now covered, fixed, or explicitly resolved with the user's input. Third advisor consult (mandatory
pre-DONE checkpoint) is complete. Visual verification is done. This row is `DONE`.

---

## Post-M8 cleanup — M4's throwaway admin checkout removed (2026-08-26)

M4's evidence above recorded `pages/admin/billing/AdminCheckoutPage.tsx` at
`/dashboard/admin/billing/checkout` as a "throwaway entry point (M2 replaces the trigger, not the
checkout surface itself)". That prediction turned out to be **half right**: M2 replaced the trigger
*and* the surface. M2 built a fully independent checkout —
`pages/public/instituteOnboarding/InstituteOnboardingCheckout.tsx` (tokenized/public, shell-free,
funnel theme, promo field, legal nav) — which shares nothing with the admin page beyond the
`razorpayCheckout` / `addressFormat` utils. The admin page had since sat orphaned: routed but
linked from nowhere, reachable only by typing the URL.

Removed this pass: the component file, its `lazy()` import, and its `<Route>` in `App.tsx`; the
now-empty `pages/admin/billing/` directory; and a stale comment reference in
`routes/institutes.ts`. The **endpoint** `POST /billing/checkout` is deliberately kept — it is
still the live continuation/honor-period path called by `pages/billing/BillingPortalPage.tsx`.
Every checkout/billing purpose is now served by a real, wired surface: onboarding checkout
(M2), hosted billing portal + invoices (M8).

Both builds green after removal: `npx tsc -p apps/api/tsconfig.build.json` clean;
`pnpm --filter web build:check` clean. Web-only + one API comment — no behavior change, no
redeploy strictly required for the API.

---

### M3.3 — Dual-role institute-admin + coordinator (MD14) (2026-08-27)

Advisor consulted before executing (this touches MD13's admin-count invariant and MD1/MD9's
"coordinator is flag-derived, never coerced onto institute-admin's role" territory) — confirmed the
additive-flag design (base `role` stays `'institute-admin'`, never coerced; `isCoordinator` composes
on top, extending the existing `admin`-is-implicitly-coordinator precedent in
`roleService.ts:32`) and flagged the exact fallback gaps to close before calling it done.

**Backend:**
- `roleService.ts`'s `getAuthContext`: `isCoordinatorRole` now also true for
  `role === 'institute-admin' && isCoordinator`; `ctx.role` is still only coerced to `'coordinator'`
  for faculty (institute-admin's literal role is what MD13's admin-count query and `auth.ts`'s
  billing-desk/export-grant gates key off — coercing it would break both).
- Closed the fallback gaps a flag-only change would have missed: `rbacGuard` (`middleware/rbac.ts`)
  had no `isCoordinator` fallback at all (unlike `authorize()`); `facultyGuard`'s role-list and
  `requireCoordinator` check both rejected base role `'institute-admin'` outright — both fixed.
  `getUserPermissions` (`middleware/auth.ts`) now unions the coordinator permission list in for a
  dual-role institute-admin.
- `services/adminService.ts`: `updateUserRole` no longer force-resets `isCoordinator` to `false` on
  every role edit — it's preserved when the base role stays/becomes `faculty` or `institute-admin`
  directly, and only reset on the "Coordinator" pseudo-role selection (forces true) or a move to a
  role that can't carry it (student/view-only/admin, forces false). New `setCoordinatorFlag()` —
  the actual grant/revoke mechanism, idempotent, `faculty`/`institute-admin` only.
- **Per explicit user decision**: `transferInstituteAdmin` no longer resets `isCoordinator: false` on
  either side of the atomic swap — it's per-person, not tied to the institute-admin "slot". An actor
  who was institute-admin-and-coordinator lands as a plain coordinator after demoting (not bare
  faculty — the existing `role==='faculty' && isCoordinator` coercion already produces this for
  free); a target who was already a faculty-coordinator is immediately dual-role on promotion.
- Two new endpoints, both audited: `PATCH /admin/users/:userId/coordinator-flag` (global admin only)
  and `PATCH /institutes/me/coordinator-flag` (institute-admin, self-targeted only).

**Frontend:**
- `types/index.ts`: `User.isCoordinator?: boolean` added (was already sent by the API, just untyped).
- New `hooks/useActiveDashboard.ts` + `stores/dashboardViewStore.ts`: `getCapabilities(user)` returns
  `['institute-admin', 'coordinator']` for a dual-role user, `[user.role]` for everyone else;
  `useActiveRole()` resolves which dashboard renders (localStorage-persisted per user id, defaults
  to institute-admin) — a pure client-side view preference, never sent to the server or the JWT,
  since the backend authorizes both capabilities at all times regardless of which is "active".
- `AuthContext.tsx`'s `hasRole` now matches against `getCapabilities(user)` instead of exact
  `user.role` equality — byte-identical behavior for every non-dual user; this is what keeps
  `AuthGuard` capability-based so a bookmarked coordinator-only or institute-admin-only route works
  regardless of which dashboard is currently displayed.
- `Sidebar.tsx`: nav/colors now key off `useActiveRole()` instead of `user.role`. Profile menu gains,
  for an institute-admin: "Switch to Coordinator" / "Switch to Admin" (only shown once dual-role) and
  "Become a Coordinator" / "Remove Coordinator Access" (the self-service toggle, per user decision —
  lives in the same profile menu as the switch, not on the Profile page). Losing the flag while
  "Coordinator" is the active dashboard snaps the view back to Institute Admin.
- `UserManagementModule.tsx` (Master Control): the edit-role modal gets an "Also grant Coordinator
  access" checkbox, shown only for the global admin when the selected role is `institute-admin` (per
  user decision on placement) — a separate mutation from the role-select dropdown, since the
  pre-existing `'coordinator'` pseudo-role would demote an institute-admin to faculty. Table badge
  shows "Institute-admin + Coordinator" for a dual-role user.
- `DashboardPage.tsx`: the coordinator/institute-admin dashboard branch now follows `useActiveRole()`
  instead of `user.role` (which never changes for a dual-role user).

**Docs:** MD14 added to `MONETIZATION_PLAN.md`'s locked-decisions table.

**New test file**: `__tests__/m3/dualRoleCoordinator.test.ts` — 23 tests, covering:
- `rbacGuard`'s new coordinator fallback (a plain institute-admin still 403s a `rbacGuard('coordinator', ...)`
  route; a dual-role one gets through).
- `facultyGuard`'s broadened `isFacultyLike`/`requireCoordinator` check, both for a `facultyGuard(true)`
  route and a plain `facultyGuard()` route — plus a routing-order discovery along the way: `GET
  /projects/pending` is dead code, shadowed by the earlier-registered `GET /projects/:id` for every GET
  (pre-existing bug, unrelated to MD14 — worked around in the test via `POST /:id/approve` instead,
  not fixed, since it's out of this task's scope).
- Both new endpoints (`PATCH /admin/users/:userId/coordinator-flag`, `PATCH /institutes/me/coordinator-flag`):
  grant, revoke, idempotent no-op, rejecting a role that can't carry the flag (student), rejecting a
  non-privileged caller, and the flag unlocking a coordinator route on the very next request (cache
  invalidated immediately, no TTL wait).
- `updateUserRole`'s preserve/reset rules: a plain role edit that keeps the base role at
  institute-admin or faculty preserves the flag; moving to student resets it; the `'coordinator'`
  pseudo-role still forces it true (regression check).
- `transferInstituteAdmin`'s MD14 change end-to-end: a dual-role actor demotes to a plain coordinator
  (verified via a follow-up request on their own stale token reaching a coordinator-only route, not
  just a DB-field check), a plain actor demotes to bare faculty, and a target who was already a
  faculty-coordinator is dual-role the instant they become institute-admin.

Ran alongside the pre-existing suites most likely to regress from the RBAC-layer changes
(`__tests__/m1/instituteAdminAccess.test.ts`, `__tests__/m3/instituteAdminConsole.test.ts`,
`__tests__/p1/domainRemodel.test.ts`, `__tests__/p9a5/facultyDashboard.test.ts` — includes a plain
faculty-coordinator hitting `facultyGuard`, `__tests__/g8/controlPanelInstituteScoping.test.ts`,
`__tests__/g4g5g6g7/feedbackInstituteScoping.test.ts`, `__tests__/windows/windowSequencing.test.ts`),
then the **full API suite**: 65/65 suites, 560/560 tests, all green. Both builds green: `npx tsc -p
apps/api/tsconfig.build.json` clean; `pnpm --filter web build:check` clean (tsc + vite build).
Committed `1cf418e`, pushed to `main`. Manual click-through (login as a dual-role institute-admin,
exercise both dashboards, toggle the flag both directions, run a transfer with the flag set) is the
user's own pass, not performed here.

---

## Planned — not yet executed

Added 2026-08-27 with locked decisions MD15–MD20. Each is an out-of-band phase in the same sense as
M3.1/M3.2/M3.3/lockout-export. Advisor consulted 2026-08-27 (pre-schema checkpoint) — its answers
revised MD18 (separate `pendingReplacement.newSubscriptionId` pointer, **not** shared with
`continuationSubscriptionId`) and confirmed: unset `seatLimit` = uncapped, so downgrade sets 3000 /
upgrade sets the owner-priced figure; the seat count must reuse `countInstituteSeats` everywhere; the
`firstActivatedAt` re-freeze guard is not upgrade-specific and belongs in `handleSubscriptionCharged`
once. Read `docs/design/FRONTEND_DESIGN_GUIDE.md` in full before the frontend work.

**Execution progress:**
- **frozen-shell-redesign — CODE COMPLETE, redesign iteration uncommitted.** `middleware/auth.ts`
  gate exemption (billing + `PATCH /users/me` + `/mobile-verification/*` for a frozen institute-admin,
  exact-path); `AppLayout.tsx` real shell + `frozenAllowedPath` redirect; `Sidebar.tsx`
  `FROZEN_INSTITUTE_ADMIN_NAV` (single "DNS Verification" item); new
  `pages/institute/VerifyDomainPage.tsx` (route, not overlay); `InstituteFrozenDnsModal.tsx` deleted.
  Shell + first-pass page committed `3f30c05`. **2026-08-28 owner feedback:** the first-pass page sat
  inside its own bordered card, which is redundant inside the app canvas. Reworked to the standard
  dashboard shell — `PageRoot` + sticky `PageHeader` (title "Verify your domain", `ShieldCheck` icon,
  check-verification action in the header + a repeat in the records-card footer) + `AdminPageBody`
  rail, hairline sections (`Setup` progress stepper, deadline strip, `DNS records` card), no
  page-level card wrapper. `pnpm --filter web build:check` green. **Not yet:** committed to Render,
  visual-verified on 5173 (both themes, 375/768/1280px).
- **tier-downgrade / tier-upgrade — DONE (owner-accepted 2026-08-28).** Committed `726c893` (core) +
  `34f5aab` (routes/job/approval) + `3f30c05` (UI) + `d897865` (predicate cleanup); pushed. Live
  visual verification of the Billing "Plan" section and Enrolments "Upgrade requests" UI deferred to
  the owner.
  - **Core (committed, `726c893`):** `Institute.pendingReplacement` sub-doc (`PendingReplacementSchema`,
    additive, no default — its own `newSubscriptionId` pointer, never `continuationSubscriptionId`, per
    the revised MD18); `webhookService.applyPlanChangeSwap` + `tryAuthorizePlanChange`;
    `findInstituteBySubscription` `$or` += `pendingReplacement.newSubscriptionId`;
    `handleSubscriptionCharged` swap branch (runs before the PaymentRecord block so a cycle-end
    reconstruction uses the new plan's amounts) + the `!firstActivatedAt` re-freeze guard on the
    provision branch; `handleSubscriptionCancelled` branches for replacement-cancelled (undo/abort) and
    old-sub-ended (downgrade-prep teardown, no lockout); `handleZeroChargeMandate` calls
    `tryAuthorizePlanChange`; `instituteService.countInstituteSeats` shared helper; tier-change
    notification templates + `channelPolicy` entries.
  - **Wiring (committed `34f5aab`):** new `services/paymentGateway/planChangeService.ts` —
    `getPlanChangeRequirements`, `requestPlanChange` (downgrade: seat-gate + create the Standard
    replacement sub at `start_at = nextBillingDate`; upgrade: record the request + owner-notify, no
    sub yet), `approvePlanChange` (owner prices → creates the Institution Plan → sets
    `adminSetPrice` **at approval, not swap** per advisor), `createPlanChangeCheckout` (upgrade:
    addon-funded cycle-1 for immediate / `start_at` for cycle-end + a pending cycle-1 PaymentRecord;
    downgrade: hand back the existing sub id for mandate auth), `cancelPendingPlanChange` (undo;
    too-late once `oldSubCancelScheduledAt` is set → opens the honor period so "Keep subscription" is
    the recovery), `runPlanChangeEffectPrep` (every 15 min: abort if unauthorized / over-cap / within
    2h of renewal, else cancel-schedule the outgoing sub ~24h out), `expireStalePlanChangeRequests`
    (same job: an un-authorized *immediate* upgrade — `effectiveMode: 'immediate'`, no `authorizedAt`,
    `requestedAt` older than a 7-day TTL — is swept: any dangling replacement sub cancelled + its
    pending PaymentRecord failed, `pendingReplacement` cleared, `requestedTier` reverted to `plan`,
    `billing.plan-change-aborted` audit + notify). `cancelPendingPlanChange` and the effect-prep abort
    now also revert `requestedTier` so the three abort paths leave identical state. Routes in `routes/billing.ts`
    (`GET /plan-change/requirements`, `POST /plan-change`, `/plan-change/checkout`, `/plan-change/cancel`)
    + `routes/institutes.ts` (`POST /admin/:id/approve-plan-change`); `GET /billing/status` now returns
    a `planChange` summary. Job registered in `worker/jobs.ts` (`billing-plan-change-effect-prep`).
  - **UI (committed `3f30c05`):** `BillingPortalPage.tsx` "Plan" section (upgrade delta-form / downgrade
    confirm / pending-state + authorize via Checkout.js / undo); `InstituteEnrolmentsPage.tsx`
    "Upgrade requests" section + "Price this upgrade" modal (price + seat limit).
  - **Tests:** `__tests__/planChange/webhookSwap.test.ts` (7 — immediate-upgrade swap without
    re-freeze, cycle-end-downgrade reconstruction at Standard price, over-cap-at-swap overage notice,
    the re-freeze guard, replacement-cancelled clears `pendingReplacement`, old-sub-ended no lockout,
    too-late-undo honor-period recovery) + `__tests__/planChange/routes.test.ts` (13 — requirements,
    upgrade request + owner ping, seat-limit validation, downgrade 409 over cap, downgrade schedules
    the replacement sub, dup/same-plan guards, approve mints the Plan + stores `adminSetPrice`,
    checkout mints the sub + pending PaymentRecord, `NOT_PRICED` guard, undo + too-late honor-period,
    `runPlanChangeEffectPrep` proceed/abort-unauthorized/abort-over-cap, and
    `expireStalePlanChangeRequests` expires past-TTL / never-priced / leaves fresh + authorized alone).
    **API `tsc` green; `pnpm --filter web build:check` green.**
  - **Residual risk:** live-mode Razorpay behaviour of `createSubscription` with an addon on a second
    sub for an already-active customer (the immediate-upgrade path) is only exercised in test mode /
    mocked — the M4 live-cutover open items apply here too. Worth one test-mode call verifying the
    addon shows as a distinct invoice line before anyone runs a live upgrade.

### frozen-shell-redesign (MD15, MD16)

**Objective:** the `frozen-pending-dns` institute-admin gets a normal dashboard shell — Sidebar,
profile popover, Billing — with DNS verification as the single available page, instead of today's
blocking overlay that also 403s the whole Billing surface.

**Scope:**
- **Server gate** (`apps/api/src/middleware/auth.ts`): add `frozen-pending-dns` to the billing-route
  exemption for `institute-admin` (join `suspended-non-payment`/`cancelled`; exact `/api/v1/billing`
  prefix, still minus `/webhook`). Add an **exact-path** exemption for the profile read/update
  endpoints only — never a `/api/v1/users` prefix open. Verify what the profile page actually calls
  first (mobile-OTP / calendar endpoints stay gated; those sub-features may render disabled while
  frozen).
- **Frozen shell** (`apps/web/src/components/layout/AppLayout.tsx`): model a `frozen-pending-dns`
  branch on the existing `isBillingLocked` branch (`AppLayout.tsx:168-196`) — mount `Sidebar` +
  chrome, pass-through for the DNS page / profile / settings, `<Navigate>` elsewhere. Do not keep the
  bare `FrozenShellSignOut` + modal shell.
- **Frozen nav**: a single-item nav list for `institute-admin` while frozen ("DNS Verification"),
  swapped in by the shell (new list in `ROLE_NAVIGATION` or shell-local).
- **DNS-as-page**: move `InstituteFrozenDnsModal`'s body to a real route (e.g.
  `/dashboard/verify-domain`); keep `window.location.reload()` on success. Retire the
  `fixed inset-0 z-[100]` overlay (M3.2 sign-out-bug pattern).
- **Cancel/re-subscribe while frozen** (MD16): confirm `POST /billing/cancel` +
  honor-period continuation re-subscribe both work once the gate lets the page load; add a test that
  the DNS-deadline lockout path and the scheduled-cancel lockout path can't both fire on one
  institute.

**Verification:** a `frozen-pending-dns` institute-admin can open `/billing`, cancel, and re-subscribe
same-tier; the DNS page unlocks the full nav on success; every non-exempt route still 403s; other
institute users (none exist yet at this state) unaffected. Live-verify on port 5173, both themes,
375/768/1280px. If `apps/api` changed, commit to Render before visual verification (per `CLAUDE.md`).

### tier-downgrade (MD17 downgrade half, MD18, MD19)

**Objective:** an `active` Institution institute-admin can schedule a downgrade to Standard, effective
at the next cycle boundary, gated on seats.

**Scope:**
- Schema (advisor consult): `Institute.pendingReplacement` sub-doc per MD18
  (`kind: 'honor-continuation' | 'plan-change'`, `direction`, `targetPlan`, `effectiveMode`, etc.);
  extend `isContinuationPendingAuth` / `isHonorPeriod` / the `POST /billing/checkout` honor gate to
  read `pendingReplacement.kind`.
- `POST /billing/plan-change` (downgrade): refuse if current active-user count > 3,000 (real count in
  the error); otherwise create the Standard sub with `start_at = nextBillingDate`, no addon; store in
  `continuationSubscriptionId` + `pendingReplacement`.
- Webhook: on the scheduled Standard sub's activation/first charge at cycle end, swap
  `razorpaySubscriptionId` + `plan` + `seatLimit` + `recurringCycleAmounts` atomically; the old
  Institution sub's trailing `subscription.cancelled` is a no-op (`formerRazorpaySubscriptionIds`).
- `gracePeriodJob.ts` (every 15 min, alongside scheduled-cancel expiry — not a new job): re-check a
  pending downgrade at effect time; if now over 3,000, auto-cancel the downgrade, keep Institution,
  notify institute-admin + platform owner.
- Billing page: show a pending downgrade with its effective date + an "undo" that cancels the new sub
  and clears the slot.

**Verification:** downgrade scheduled → cycle end → Standard active, `seatLimit` = Standard,
`recurringCycleAmounts` recomputed; over-cap downgrade refused at scheduling and auto-cancelled at
effect time; undo works; a tampered target price is server-ignored.

### tier-upgrade (MD17 upgrade half, MD18, MD19 upgrade, MD20)

**Objective:** a Standard institute-admin can request an Institution upgrade; the platform owner
prices and approves it in the Enrolments console; on the institute-admin's mandate authorization the
switch is immediate (fresh cycle-1 charge, no proration, current-cycle remainder forfeited).

**Scope:**
- `GET /billing/plan-change/requirements`: server-computed list of fields Standard onboarding omitted
  and still unset (`expectedStudentCount` / `expectedFacultyCount`).
- Delta-form (no wizard re-run, no re-OTP): those ranges + optional justification note; length-capped.
- `InstituteEnrolmentsPage`: a new stage in the existing staged ops console for "upgrade requested" →
  owner sets `adminSetPrice` and approves → creates the Institution Razorpay `Plan` (M4 design) →
  notifies the institute-admin.
- Immediate-swap money path (advisor consult): create + authorize the new Institution sub (charges
  cycle-1 now at the approved price), **populate `formerRazorpaySubscriptionIds` and swap
  `razorpaySubscriptionId` before cancelling the old Standard sub**; raise `seatLimit` +
  recompute `recurringCycleAmounts` atomically with the `plan` swap.
- ⚠ `handleSubscriptionCharged`: the immediate-upgrade cycle-1 charge is `subscription.charged` /
  `paid_count === 1` on an already-`active` institute — **guard against re-freezing** a
  past-`firstActivatedAt` institute back to `frozen-pending-dns`. Highest-severity item; explicit
  test required.
- "Schedule at renewal" alternative: same as a downgrade (new sub, `start_at = nextBillingDate`, no
  charge today).
- Post-lockout: no self-serve tier picker — a tier change only via the admin-issued `/resume/:token`
  with the owner setting the target tier/price (MD20; preserves the M8 no-self-serve-after-lockout
  invariant).

**Verification:** request → price/approve → authorize → Institution active same day, cycle-1 invoice
generated (itemized, MD11/MD12), `seatLimit`/`recurringCycleAmounts` updated; the already-verified
institute is **not** re-frozen by the cycle-1 webhook; old Standard sub's trailing cancel is a
no-op; abandoned authorization leaves the old subscription and access intact.
