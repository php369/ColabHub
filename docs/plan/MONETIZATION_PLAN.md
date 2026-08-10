# Monetization & Institute-Admin Plan

**Created:** 2026-08-10 · **Owner:** Poojan Patel · **Executor:** Claude Code (phase-by-phase)

ColabHub is moving from "single-tenant tool SRM-AP uses" to "a product other universities pay for."
Today an admin must manually generate a link before any lead can do anything, there's no pricing
page, no payment path, and no institute-scoped admin role — the single global `admin` has to
hand-hold every institute forever, which doesn't scale for a one-person-operated platform. This
plan adds a self-serve (and admin-mediated custom-deal) enrollment path, recurring billing via
Razorpay, and a new `institute-admin` role that lets each paying institute run itself.

This is a **fourth track**, independent of `MASTER_PLAN.md` (P\*, backend refactor, DONE),
`DESIGN_REFRESH_PLAN.md` (D\*, visual restyle, DONE through D9.5), and `GENERALIZATION_PLAN.md`
(W\*/G\*, multi-tenancy, DONE through G14). It uses `M`-prefixed phases and `MD`-numbered locked
decisions — none of `M`/`MD` are used by any other track. It runs alongside its sibling
`PREMIUM_UX_PLAN.md` (`V`\*/`VD`\*); the two are independent except where explicitly cross-referenced
below (M6 depends on `PREMIUM_UX_PLAN.md`'s V0).

**Guiding standard**: in an era where AI makes it trivial to stand up a working website, what
justifies a premium price and earns the client's trust is the accumulation of small, deliberate
touches — states nobody forces you to design but you design anyway, the impression the product
leaves in the first ten seconds. Every phase here is judged against that bar, not just "does it
work." This applies as much to the payment/billing UX as to anything in the visual track.

All work must continue to honor `CLAUDE.md`'s standing rules (no hardcoded institution specifics,
audit every mutation, notifications through the service interface, server-side validation as source
of truth, length caps on every free-text field) and the responsive/dark-mode patterns from
`DESIGN_REFRESH_PLAN.md` D9 / `PREMIUM_UX_PLAN.md`.

---

## How to execute this plan (protocol)

Same protocol as `MASTER_PLAN.md` and `GENERALIZATION_PLAN.md`, applied to this track's own status
file:

1. The user triggers work with **"execute monetization phase N"** (or similar, unambiguous
   reference to an M phase below).
2. Before touching phase N, **verify its stated prerequisite phase** is `DONE` in
   [MONETIZATION_STATUS.md](MONETIZATION_STATUS.md), and spot-check 2–3 of its evidence bullets. Do
   not re-audit the whole codebase.
3. Execute phase N per its task list below — the plan is the *what*, the executor decides the *how*
   at execution time against the then-current code. Re-verify any cited file/line still points at
   the described code before relying on it — the codebase moves between phases, and this plan was
   written before any of its own phases executed.
4. On completion, run the phase's **Verification criteria**, then update `MONETIZATION_STATUS.md`:
   status `DONE`, date, commit hash, 3–8 tight evidence bullets.
5. Every phase must leave both builds green: web `pnpm --filter web build:check`, API
   `tsc -p apps/api/tsconfig.build.json`.
6. Per this repo's model usage policy: **consult advisor before executing M0** (schema change) **and
   before executing or marking done M4 and M8** (payment infrastructure and the security pass — real
   money and tenant data flow through this track).
7. Visual verification of any UI this track produces happens on port 5173 only, and if any
   `apps/api` file changed, prompt the user to commit it to Render before visual-verifying —
   per `CLAUDE.md`.
8. **Any phase touching frontend code must first read
   [`docs/design/FRONTEND_DESIGN_GUIDE.md`](../design/FRONTEND_DESIGN_GUIDE.md) in full** (added
   2026-08-11) — it is canonical for identity, typography, layout, motion, scroll, theming, and
   the verification bar, with the approved public pages as reference implementation.

---

## Research corrections / grounding (recorded so a cold session doesn't re-derive them)

- **No `institute-admin` role exists yet.** Persisted `UserRole` (`apps/api/src/models/User.ts:9`)
  is `'student' | 'faculty' | 'admin' | 'view-only'`; `coordinator` is a derived flag
  (`isCoordinator` + optional `coordinatorProjectTypeId`), not stored. `institute-admin` is
  inherently tenant-scoped (unlike coordinator's per-track scoping within one tenant) — a new stored
  `UserRole` value is the right fit (MD1).
- **`useInstituteScope()` (`apps/web/src/hooks/useInstituteScope.tsx`) already does the right thing
  for a new non-`admin` role for free**: it special-cases `role === 'admin'` for the cross-institute
  picker; every other role (including `institute-admin`) falls through to
  `instituteId: user.instituteId, isAdminScope: false` — pinned to one institute, no picker, no hook
  change needed. The real work is the per-route allow-list (`authorize()` in `middleware/auth.ts`,
  `rbac.ts` guards) and mirroring enforcement server-side (M1).
- **G14's DNS-verification approve endpoint** (`POST /institutes/admin/:id/approve`,
  `apps/api/src/routes/institutes.ts:166`) is the pattern to copy for every new access-gate check in
  this plan: it **re-derives** verification completeness at the enforcement point
  (`isDnsVerificationComplete(institute)`) rather than trusting a cached `dnsVerifiedAt` timestamp,
  and performs side effects (`SystemConfig` creation) *before* flipping the record live. Every new
  gate this plan adds (`accessState` checks, institute-admin route scoping) must follow the same
  discipline: re-derive server-side per request, never trust a client claim or a stale cached flag.
- **Coordinator scoping is confirmed binary today** (`User.ts:39-41`, D10):
  `coordinatorProjectTypeId` unset = all tracks; set = exactly one track. There is no "some tracks
  but not all" option. **MD9 keeps this unchanged** — representable today as "global" for the
  multi-but-not-all case, slightly over-privileged but functionally harmless since the
  institute-admin above is the real authority boundary. What must change is the institute-admin's
  user-management UI (M3), which must present this as an explicit choice, not a bare dropdown.
- **A reusable OTP pattern already exists**: `apps/api/src/models/InstitutePocOtpVerification.ts` —
  salted hash (`codeHash`/`codeSalt`), TTL self-delete via a Mongo `expireAfterSeconds: 0` index on
  `expiresAt`, 5-attempt cap, keyed by `instituteId` (unauthenticated public-form trust model,
  deliberately distinct from the authenticated-user `MobileOtpVerification`). MD10's email-OTP model
  mirrors this exactly.
- **`docs/FUTURE_PLANS.md` already specifies two backend items** folded into M7: AuditLog retention
  (no TTL/purge job today, unlike `Notification`'s D23 pattern) and `GET /meetings/:id/mom/file`
  buffering the full PDF instead of streaming from R2 (`apps/api/src/routes/meetings.ts:301`).
- **No payment SDK or pricing code exists anywhere** in the repo (confirmed via a dependency grep
  across every `package.json`) — this track is fully greenfield on that front.
- **Indian institutional payment reality**: the payer is typically a faculty member paying
  personally (for later institutional reimbursement), not a procurement department — this is *why*
  payment can gate provisioning here (MD2/MD3) without stranding real buyers, unlike a pure
  PO/invoice B2B flow.

---

## The payment/DNS/access state machine (this track's spine)

One field, `Institute.accessState`, drives everything below. **Enforced server-side only**,
re-derived per request in `getAuthContext`/`authenticate` from `Institute` — never trusted from a
client claim, exactly like G14's `isDnsVerificationComplete` re-derivation. Frontend gating is
presentation only, never the enforcement boundary.

| `accessState` | Set by | institute-admin sees | Other institute users see |
|---|---|---|---|
| `frozen-pending-dns` | payment success (either tier) | Blocking, non-dismissable DNS-verification modal on every login; dashboard visually present but inert behind it. | *(no other users exist yet — institute-admin enrolls them only after unlocking)* |
| `active` | DNS verification complete | Full portal. | Full portal. |
| `overdue` | Razorpay auto-debit failed, **or** the monthly cycle rolled over with no payment method on file | Full portal **+ persistent critical banner** ("payment failed / no payment method, N days to resolve"), critical alert email, in-app notification. **Not blocked** — the 2-day grace period is only meaningful if the institute keeps working during it. | Full portal, no banner (this is the admin's problem to resolve). |
| `suspended-non-payment` | grace period expired, no successful charge | **Billing page only** — the institute-admin must always retain a path to pay their way out, or a lockout becomes unrecoverable without manual intervention, the exact failure mode this plan exists to eliminate. | Full lockout screen ("access suspended, contact your institute admin"). |

Two traps a phase must not get backwards: **`overdue` blocks nothing**; **`suspended-non-payment`
still permits the institute-admin's Billing page specifically.**

---

## Locked decisions (do not re-ask)

| # | Decision |
|---|----------|
| MD1 | **`institute-admin` is a new persisted `UserRole` value**, tenant-scoped via `instituteId`. `coordinator` remains flag-derived (unchanged, MD9) — a deliberate divergence, since institute-admin's scoping boundary (a tenant) differs in kind from coordinator's (a track flag within one tenant). |
| MD2 | **Access is governed by `Institute.accessState`** per the state machine above. Payment gates creation of a frozen institute-admin account; DNS verification unlocks it; auto-debit failure never blocks access during the grace period; only grace-period expiry triggers a full institute-wide lockout, and even then the institute-admin retains billing-page access. |
| MD3 | **Two enrollment paths, both ending in the same state machine**: **Standard** tier pays immediately as part of the onboarding form (fixed price, self-serve, no admin involvement) and lands in `frozen-pending-dns` right after payment. **Institution** tier submits a request with no payment yet; the platform owner manually sets a custom price and approves-for-payment in the redesigned `InstituteEnrolmentsPage`, which emails a tokenized payment link; once paid, it lands in the identical `frozen-pending-dns` state and unlocks the same way. |
| MD4 | **Billing is monthly and auto-recurring via Razorpay Subscriptions** (UPI Autopay / eNACH / card mandate) — not manual. The cycle is a rolling **30/31-day period computed dynamically from the subscription's start date** (Razorpay's monthly-interval anniversary billing), *not* anchored to calendar-month start. On charge failure **or** a cycle rollover with no payment method on file: critical email + in-app notification, 2-day grace period (`overdue`, not blocked), then `suspended-non-payment` if unresolved. ⚠ Execution-time reality (M4): RBI's e-mandate rules require additional-factor authentication per debit above ₹15,000 on card/UPI Autopay rails — ₹35,000+GST will **not** silently auto-debit there; **eNACH (bank mandate)** is the rail that reliably works at this amount. Verify current limits against Razorpay's docs during M4 and steer the payment-method UI accordingly. |
| MD5 | **Tiers: "Standard" (≤3,000 seats, fixed ₹35,000/month + GST) and "Institution" (>3,000 seats, custom price set manually per deal, no self-serve price shown, "Popular" tag).** |
| MD6 | **Seats = all active users combined** (students + faculty + coordinators + view-only), capped at 3,000 for Standard — and **enforced server-side on every user-creation path** (eligibility bulk upload, admin add-user, and domain-match auto-provisioning at first login), not just displayed. Graceful UX: warn as the cap approaches, clear error + Institution-tier upsell at the cap (M1). |
| MD7 | **`institute-admin` gets an institute-locked subset of today's global-admin surfaces**: Term Plan, Eligibility Upload, Control Panel, Notification Rules, a single-institute-scoped Master-Control-style view, and the new Billing page. Explicitly **excludes** Institute Enrolments and Feedback. Enforced server-side per route (G14-style re-derive), never client-side-only. |
| MD8 | **Promo codes**: percent-or-flat discount, max-uses or single-use, expiry date, optional tier restriction, and an **active/inactive toggle** the platform owner can flip without deleting the code. Discount applies to the **first billing cycle only**, never a permanent recurring discount — a manually-shared code that silently discounts forever is an unrecoverable revenue leak. (Execution-time task: confirm Razorpay Subscriptions' API supports a first-cycle-only discount cleanly; if not, apply as a one-time credit/adjustment on the first invoice instead.) Generated manually via a small global-admin panel; redemption recorded on `Institute`. |
| MD9 | **Coordinator scoping is unchanged (D10, no schema change)**: `coordinatorProjectTypeId` unset = all tracks, set = exactly one. The institute-admin's user-management UI (M3) must present this as an explicit, legible choice — "all tracks" vs. a single-track picker. The "several-but-not-all tracks" case maps to "all tracks" — a documented, accepted over-grant (the institute-admin above is the real authority boundary). If a real need emerges later, evolve `coordinatorProjectTypeId` into an array in its own phase rather than bolting a workaround into M3's UI. |
| MD10 | **Email OTP for onboarding-form verification mirrors `InstitutePocOtpVerification.ts` exactly** (salted hash, TTL self-delete, 5-attempt cap) as a sibling model (`InstitutePocEmailOtpVerification`), not a new one-off scheme. |
| MD11 | **We generate our own itemized invoice, always — never rely on Razorpay's receipt alone.** Razorpay only ever sees and receipts the final charged amount (e.g. ₹800); it has no concept of "Subtotal ₹1,000 − Promo ₹200 = ₹800." Every payment (both tiers, with or without a promo code) gets our own itemized invoice record (subtotal, discount line if any, tax, total) generated server-side and attached to the payment-receipt email, independent of whatever Razorpay's own standard receipt shows. |
| MD12 | **Invoice addressing is a reimbursement-proof document**: the payer is typically a faculty member paying personally and claiming reimbursement, so the invoice must prove two things simultaneously — **who paid** (the user's name/email/mobile, shown as payment details) and **who the legal tax transaction belongs to** (the addressee). The onboarding form asks a **"bill to university (for reimbursement)?" checkbox**: if **yes** (the default expectation), University Legal Name + **University GSTIN (mandatory, regex-validated — 15-char GSTIN format, server-side validation as source of truth)** + University Billing Address (full official campus address, structured with state — the state drives CGST/SGST vs. IGST) are required, and the invoice is addressed to the university; if **no** (opt-out), the user's own address is collected instead and the invoice is addressed to the individual. Our **provider-side GSTIN/legal details appear on every invoice** (from env/config — `PROVIDER_GSTIN`, `PROVIDER_LEGAL_NAME`, `PROVIDER_ADDRESS` — never hardcoded). Tax split: CGST+SGST when the addressee's state matches the provider's, IGST otherwise. Issued invoices are **immutable point-in-time snapshots** — addressee/GSTIN details are copied onto the `PaymentRecord` at generation time, never re-derived from the live `Institute` later; billing-detail edits (Billing page, M3) affect future invoices only. Graceful edge case: a GSTIN's first two digits encode its state — cross-check against the billing address state and surface a mismatch as a clear inline error, not a silent acceptance or a 500. |
| MD13 | **Exactly one institute-admin per institute, enforced server-side — with transfer, not duplication, as the institute-side path.** The self-serve flow creates one; no institute-side action can ever *increase* the count. The scoped user-management view (M3) offers "institute-admin" as a role-change option, but assigning it is an **atomic transfer**: the target is promoted and the acting institute-admin is simultaneously demoted to `faculty` in the same server-side operation (never a window with two, never a window with zero). The actor's client then forces an **immediate full-page hard refresh** so their session re-derives as faculty on the spot — no lingering admin UI. **Students can never be institute-admin** (server-side validation, not just a filtered dropdown). The only path to more than one institute-admin is the **global admin** manually assigning additional ones from global Master Control — deliberate, audited, and warned ("this institute will have N institute-admins"); if manually-assigned extras exist, a transfer by one of them still only swaps that one actor for the target (count unchanged). **Every role mutation from the institute-admin console is institute-scoped**: the target user's `instituteId` must match the actor's, re-derived server-side per request — cross-institute role changes are impossible even by direct API call. Graceful edge cases: transfer-to-self is rejected as a no-op; transfer to a student or to a user of another institute is rejected with a specific error; a global admin demoting the *only* institute-admin gets an explicit "this institute will be left with no admin" warning before proceeding; on any role change, the auth-context cache is invalidated so the old role dies immediately, not at TTL expiry. |

---

## Target domain additions

New/changed MongoDB collections. Names are canonical for phases M0+.

**New:**
- `PromoCode` — `code` (unique), `discountType: 'percent' | 'flat'`, `discountValue`, `maxUses`,
  `usedCount`, `expiresAt`, `tierRestriction?`, `active`, `createdBy`.
- `InstitutePocEmailOtpVerification` — mirrors `InstitutePocOtpVerification.ts` exactly, `email`
  field instead of `phoneE164`.
- `PaymentRecord` — local invoice/payment ledger: `instituteId`, `subtotal`, `discountAmount`,
  `promoCodeUsed?`, `taxAmount` split as `cgst`/`sgst`/`igst` per MD12, `total`, `status`,
  `razorpayPaymentId`/`orderId`/`subscriptionId`, `ourInvoiceNumber`, `ourInvoiceUrl`, `timestamp`,
  plus **immutable invoice-addressing snapshots** (MD12): `billedTo: 'university' | 'individual'`,
  payer details (name/email/mobile), addressee details (legal name, GSTIN if university, full
  address incl. state) — copied at generation time, never re-derived from the live `Institute`.

**Changed:**
- `UserRole` (`apps/api/src/models/User.ts:9`) / `EffectiveRole`
  (`apps/api/src/services/authService.ts:13`) — add `'institute-admin'`. Mirror in
  `apps/web/src/types/index.ts`.
- `Institute` (`apps/api/src/models/Institute.ts`) — add `plan: 'standard' | 'institution' | null`,
  `seatLimit`, `requestedTier`, `adminSetPrice` (Institution tier only), `accessState`,
  `billingStatus`, `razorpaySubscriptionId`, `razorpayCustomerId`, `paymentMethodStatus`,
  `nextBillingDate`, `gracePeriodEndsAt`, and the MD12 billing/tax block: `billToUniversity`
  (boolean, the reimbursement checkbox), `legalName?`, `gstin?` (mandatory-when-`billToUniversity`,
  enforced in service-layer validation — Mongoose can't express the conditional cleanly),
  `billingAddress?` (structured: lines, city, **state**, PIN — state drives CGST/SGST vs. IGST),
  and `payerAddress?` (the opt-out path's individual address). **A missing/unset `accessState` is
  treated as `'active'`** — legacy institutes (SRM-AP) are grandfathered without a migration; only
  rows this track's flows create ever carry the gating states.

---

## Phases

**Phase numbers are identifiers, not execution order.** The payment core (M4) must exist before the
onboarding flow (M2) can be verified end-to-end — M2's Standard path pays *during* onboarding.
**Recommended execution order: M0 → M1 → M4 → M2 → M3 → M5 → M6 → M8**, with M7 slotting in
anywhere after M0. Each phase's own **Prerequisite** line is authoritative.

### Phase M0 — Schema + role foundation

⚠ **Advisor consult required before executing** (schema change).

**Objective:** land every new model/field this track needs, with zero behavior change — pure
additive schema work.

**Tasks:**
- Add `'institute-admin'` to `UserRole` and `EffectiveRole` per the Target domain additions above.
- Add the new `Institute` fields listed above; all optional/backward-compatible.
- Create `PromoCode`, `InstitutePocEmailOtpVerification` (mirroring
  `InstitutePocOtpVerification.ts`'s salted-hash/TTL/attempt-cap shape exactly), and `PaymentRecord`.
- Register new models in `apps/api/src/models/index.ts` per existing convention.

**Verification criteria:**
- `tsc -p apps/api/tsconfig.build.json` green.
- No existing test regresses (all new fields optional, no migration needed — greenfield).
- A throwaway document can be created against each new model with only required fields.

---

### Phase M1 — Server-side authorization + institute-wide access gating

**Prerequisite:** M0 `DONE`.

**Objective:** make `institute-admin` a real, safely-scoped role, and make `Institute.accessState`
an enforced server-side gate for every request in an institute, not just a frontend hint.

**Tasks:**
- Extend `authorize()` (`middleware/auth.ts`) and the `rbac.ts` guards to accept `'institute-admin'`;
  update `getUserPermissions()`.
- Per MD7, add `institute-admin` to the allow-list of: Term Plan, Eligibility Upload, Control Panel,
  Notification Rules, the new scoped Master-Control-style routes (M3), Billing (page built in M3,
  checkout/payment routes in M4). Explicitly
  confirm it is **not** added to Institute Enrolments or Feedback routes.
- Add a server-side `instituteId` match check on every included route — never trust `req.user`'s
  claimed institute alone without confirming it against the target resource's actual institute.
- Add the access-gating check to `getAuthContext`/`authenticate`: re-derive `Institute.accessState`
  every request per the state-machine table; return `INSTITUTE_FROZEN_PENDING_DNS` or
  `INSTITUTE_SUSPENDED_NON_PAYMENT` error codes for the frontend to render as the matching blocking
  screen. Applies to every user of that institute, not just `institute-admin` sessions. An
  unset `accessState` (legacy institutes) short-circuits to `active` — no gating.
- **Seat-cap enforcement (MD6)** on every user-creation path: eligibility bulk upload, admin
  add-user (`POST /admin/users/add`), and — the easy-to-miss one — **domain-match
  auto-provisioning at first Google login** (a new student logging in with a matching email domain
  gets provisioned; at the cap, this must fail with a friendly "seat limit reached, contact your
  institute admin" screen, not a 500). Server-side count against `seatLimit`; warn the
  institute-admin in-app as usage approaches the cap.
- **Role-mutation rules (MD13)**, all server-side: every role change from an institute-admin
  session validates the target's `instituteId` matches the actor's (cross-institute mutation
  impossible even by direct API call); students can never be assigned `institute-admin`; the
  institute-side path to assigning `institute-admin` is a single **atomic transfer operation**
  (promote target + demote actor to `faculty` in one server-side step — reject transfer-to-self,
  transfer-to-student, transfer-cross-institute with specific error codes); no institute-side
  operation can increase the institute-admin count — only the global admin's Master Control can,
  with an audit entry and an N-admins warning. Invalidate the auth-context cache on every role
  change so the old role dies immediately, not at the 60s TTL.

**Verification criteria:**
- A test `institute-admin` cannot read/write another institute's data via direct API calls, even for
  a route it's otherwise allowed on (test analogous to `g14/dnsVerification.test.ts`).
- A test institute in `overdue` state serves all routes normally for every role.
- A test institute in `suspended-non-payment` state blocks every route for every role **except** the
  institute-admin's Billing routes.
- A test institute at its `seatLimit` rejects user creation on all three paths with a specific,
  friendly error; a legacy institute with no `accessState`/`seatLimit` set is entirely unaffected.
- MD13 invariant tests: an institute-admin transfer atomically swaps actor↔target (count stays 1,
  no intermediate state observable); transfer-to-self, transfer-to-student, and cross-institute
  transfer are each rejected with their specific error; a direct API attempt by an institute-admin
  to *add* (not transfer) a second institute-admin is rejected; immediately after transfer, the
  demoted actor's next request resolves as `faculty` (cache invalidated, not stale for 60s).

---

### Phase M2 — Redesigned self-serve onboarding, payment, and DNS-unlock flow

**Prerequisite:** M1 `DONE` **and** M4 `DONE` (the Standard path pays *during* onboarding — the
checkout, server-side amount computation, and webhook handling must already exist).

**Objective:** replace today's admin-must-create-the-row-first onboarding with two tier-aware
self-serve/admin-mediated paths that both terminate in the M1 state machine.

**Sequencing constraint (don't get this backwards):** the `Institute` row must be created at
**form-submission time** (status `pending`), *not* after payment — both OTP models
(`InstitutePocOtpVerification`, `InstitutePocEmailOtpVerification`) are keyed by `instituteId` and
OTP verification happens mid-form, before any payment; the Razorpay order/subscription also needs
the row as its anchor. Payment success then flips the row live (creates the `institute-admin`
`User`, sets `accessState: 'frozen-pending-dns'`) following G14's side-effect-ordering discipline —
dependent records before the state flip.

**Tasks:**
- Make `InstituteOnboardingWizard` tier-mode-aware:
  - **Standard mode**: drop the student/faculty expected-range fields entirely. Collect institute
    details, POC details, mobile (reuse the existing MSG91/`MobileOtpVerification` pattern), email
    (new `InstitutePocEmailOtpVerification` per MD10 — sent through the existing email adapter with
    a dedicated template, log-only without credentials, behind a send rate limiter mirroring
    `pocOtpSendRateLimiter`), student/faculty ID-format masks (unchanged `MaskBuilderField`). On
    completion, proceed straight into the M4 Razorpay checkout at the fixed Standard price. On
    verified payment success (per the sequencing constraint above): create the POC's
    `institute-admin` `User`, set `accessState: 'frozen-pending-dns'`, send the payment-receipt
    email (with our itemized invoice per MD11), redirect into the frozen dashboard.
  - **Institution mode**: collect institute details, POC details, *and* expected student/faculty
    ranges — no payment, no DNS yet. On submit, show the existing submitted-no-DNS-required "we'll
    be in touch" screen; create the `Institute` row `pending`/awaiting-price.
  - **Both modes collect the MD12 billing/tax block in the form itself** (before any payment —
    the checkout only *displays* these, never collects them): the "bill to university (for
    reimbursement)?" checkbox; if yes → University Legal Name, University GSTIN (regex-validated
    client-side for immediate feedback **and** server-side as the source of truth, with the
    GSTIN-state-code vs. billing-address-state cross-check surfaced as a clear inline error), and
    the full official campus billing address (structured, state required); if no → the user's own
    address for an individually-addressed invoice. Every field length-capped per the standing rule.
- Redesign `InstituteEnrolmentsPage`: primary grouping by tier (Standard / Institution), then by
  funnel stage within each (Institution: Awaiting Price → Awaiting Payment → Awaiting DNS → Active;
  Standard: Awaiting Payment → Awaiting DNS → Active; both: Suspended / Rejected — "Awaiting
  Payment" on the Standard side captures submitted-but-abandoned checkouts, which the owner should
  see, not lose). Add the "set `adminSetPrice` and approve for payment" action for Institution-tier
  rows, which generates a tokenized payment link and emails it to the submitted contact. Retain a
  **manual admin override** (activate/waive without payment, mark paid) for pilots, comps, and edge
  cases — the self-serve funnel is the default path, not the only path.
- Keep the GD11 **Cloudflare Turnstile** protection on the (now tier-aware) public form, and extend
  it to any new public endpoint this phase adds; graceful, specific error when a submitted email
  domain is already claimed by another institute (the `emailDomains` unique index will reject it —
  surface that as "this domain is already registered, contact support", not a raw 500).
- Build the frozen-dashboard UI: a non-dismissable modal wrapping the existing
  `DnsVerificationChallenge`, shown on every login while `accessState === 'frozen-pending-dns'`;
  underlying nav/dashboard visually present but inert.
- Two distinct `sendNotification()` emails, never combined: **payment receipt** (our itemized
  invoice attached/linked per MD11, immediately on payment success, both tiers) and **enrollment
  welcome/confirmation** (on DNS verification success, both tiers).

**Verification criteria:**
- End-to-end test, Standard path: submit → pay (test mode) → `institute-admin` account exists,
  `frozen-pending-dns` → DNS verify (test fixture) → `active`, both emails sent in the correct order.
- End-to-end test, Institution path: submit → admin sets price and approves → payment link email →
  pay → same frozen→active transition.
- Live-verified in the browser (dev server, port 5173) at 375/768/1280px, both themes.

---

### Phase M3 — Institute-admin dashboard, nav, and scoped user-management UI

**Prerequisite:** M2 `DONE`.

**Objective:** give a provisioned, DNS-verified institute-admin the actual console to run their
institute.

**Tasks:**
- Add `ROLE_NAVIGATION.institute-admin` (`utils/constants.ts`) + a Sidebar branch per MD7: Home,
  Term Plan, Eligibility Upload, Control Panel, Notification Rules, scoped Master-Control view,
  Billing. No Institute Enrolments, no Feedback.
- Institute-admin **Home is institute-scoped stats** (reuse the `StatsCards` pattern pinned to the
  one institute) — explicitly *not* the global admin's cross-institute `InstituteFleetSection`.
- **Build the Billing page** (this is where it's actually constructed, not just linked): plan/tier,
  seat usage vs. `seatLimit` (with the approaching-cap warning from M1), `accessState`/
  `billingStatus`, payment-method status with a set-up/update path into the M4 checkout element,
  payment history from `PaymentRecord` with per-payment itemized-invoice download (MD11), promo
  redemption shown if one was used, and an editable **billing/tax details section** (legal name,
  GSTIN, billing address, the reimbursement toggle — same regex/state-cross-check validation as the
  M2 form) that affects **future invoices only**; issued invoices are immutable snapshots per MD12.
  Also reachable from the sidebar profile popover (`PREMIUM_UX_PLAN.md` VD7).
- Build the scoped Master-Control-style user-management view (Users/Projects/Applications/
  Groups/Meetings/Audit, auto-locked to the one institute — no filter dropdown, since there's only
  one choice).
- In the user-add/edit flow, expose the coordinator-assignment choice explicitly per MD9: "all
  tracks" vs. a single-track picker — not a bare dropdown that silently means one thing.
- **Role-change UI with the MD13 transfer flow**: the role dropdown includes `institute-admin` for
  non-student targets only (students never see it offered — and the server rejects it regardless).
  Selecting it opens an explicit, unmistakable confirmation ("You are transferring institute admin
  to X. **You will immediately lose admin access and become faculty.** This cannot be undone from
  your side.") — not a generic "Are you sure?". On confirmed success, force an **immediate
  full-page hard refresh** (`window.location` reload, not a soft state update) so the demoted
  actor's session re-derives as faculty with zero lingering admin UI; if the transfer request fails
  mid-flight, surface the specific server error and change nothing client-side. The transferred-to
  user sees their new role on their next request (cache invalidated server-side in M1).

**Verification criteria:**
- Seeded `institute-admin` account: every listed nav item reachable and correctly scoped; Institute
  Enrolments and Feedback are absent from nav and return 403 if hit directly by route.
- Live-verified transfer flow: confirmation dialog wording shown, hard refresh fires on success,
  the demoted actor lands in faculty UI with no admin nav remaining; a student row's role dropdown
  never offers `institute-admin`.
- Live-verified at 375/768/1280px, both themes.

---

### Phase M4 — Razorpay integration: checkout UI + recurring subscriptions + webhooks

⚠ **Advisor consult required before executing and before marking `DONE`** — real payment
infrastructure.

**Prerequisite:** M1 `DONE` (runs **before** M2/M3 — see the execution-order note at the top of
this section; the onboarding flow pays through this phase's infrastructure).

**Objective:** the actual money-moving infrastructure: a custom checkout UI over Razorpay's
PCI-scoped payment element, real recurring billing, and a correctly state-machine-driving webhook
handler.

**Tasks:**
- Build a custom split-layout checkout (Stripe-style: cost/tax/promo-code breakdown on one side,
  Razorpay's own secure payment element for card/UPI/netbanking on the other). Actual card data
  entry stays inside Razorpay's component — never custom-built, to stay out of PCI scope.
- The checkout **displays, pre-filled and non-editable**, two sections sourced from the M2 form
  (edits happen by going back to the form, not inline — the checkout is a confirmation surface):
  **User Personal Details** (for account & payment verification: full name, email, mobile — all
  already OTP-verified) and **University Details** (for tax compliance: University Legal Name,
  University GSTIN, University Billing Address — the state within it drives CGST/SGST vs. IGST),
  or the user's own address block when they opted out of reimbursement billing (MD12).
- Server-side order/subscription creation with a **server-computed amount** — never trust a
  client-submitted price. Validate promo codes against `active`/expiry/`maxUses`/`tierRestriction`;
  apply first-cycle-only discount per MD8 (confirm Razorpay Subscriptions' API supports this
  cleanly; fall back to a one-time first-invoice credit if not). Billing cycles are rolling
  30/31-day periods from the subscription's start date (Razorpay's monthly-interval anniversary
  billing — no calendar-month anchoring), per MD4. Per MD4's ⚠: verify current RBI e-mandate
  AFA limits during this phase and steer the payment-method UI toward the rail that actually
  auto-debits at ₹35,000+GST (likely eNACH).
- Generate our own itemized invoice (subtotal / promo discount line / tax / total) server-side at
  payment-success time, per MD11/MD12, for every payment regardless of tier or promo code. The
  template is a **reimbursement-proof document**: addressed to the university (legal name, GSTIN,
  billing address) — or to the individual on the opt-out path — while separately showing the
  payer's payment details (name, email, mobile, payment method/reference), so it simultaneously
  proves who paid and who the tax transaction belongs to. Provider details (`PROVIDER_GSTIN`,
  `PROVIDER_LEGAL_NAME`, `PROVIDER_ADDRESS` from env) on every invoice; CGST+SGST vs. IGST computed
  from the addressee's state vs. the provider's; sequential `ourInvoiceNumber`; all addressing
  fields snapshotted onto `PaymentRecord` at generation time (immutable thereafter).
- Webhook handler: verify the `X-Razorpay-Signature` HMAC against `RAZORPAY_WEBHOOK_SECRET`,
  dedupe by event id (idempotent), update `billingStatus`/`accessState`/`nextBillingDate`/
  `gracePeriodEndsAt`/`PaymentRecord` per the state machine.
- Failure path: critical alert email + in-app notification → `overdue` (not blocked) → 2-day grace
  → `suspended-non-payment` if unresolved. Implement the grace-expiry transition **twice over**:
  lazily (M1's per-request re-derivation computes `suspended-non-payment` from a past
  `gracePeriodEndsAt` — the enforcement authority, correct even if a job never runs) **and** via a
  scheduled job in the existing worker (`worker/jobs.ts`, alongside the D23 retention job) whose
  only role is sending the suspension notification/email at the moment of expiry — lazy derivation
  alone can't send an email.
- Env vars needed — Render (API): `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
  `RAZORPAY_WEBHOOK_SECRET`, plus the provider identity for invoices (MD12): `PROVIDER_GSTIN`,
  `PROVIDER_LEGAL_NAME`, `PROVIDER_ADDRESS` (address includes the provider's state — one side of
  the CGST/SGST-vs-IGST comparison). Vercel (web): `VITE_RAZORPAY_KEY_ID` only — the secret must
  **never** go in a `VITE_`-prefixed var, since those compile into the client bundle.

**Verification criteria:**
- Test-mode subscription created; a mock webhook correctly drives every state-machine transition
  (`frozen-pending-dns` unaffected by billing events, `active` → `overdue` → `suspended-non-payment`
  on simulated failures, back to `active` on a recovered payment).
- Promo code correctly discounts the server-computed amount and rejects expired/exhausted/inactive
  codes; a tampered client-submitted amount is rejected server-side.
- Our itemized invoice is generated and attached for every test payment, discounted or not — and
  addressed correctly: university-addressed with GSTIN + payer details when `billToUniversity`,
  individually-addressed on the opt-out path; CGST+SGST for a same-state test addressee, IGST for a
  different-state one; a GSTIN whose embedded state code contradicts the billing-address state is
  rejected with a clear inline error at form time, never accepted silently.

---

### Phase M5 — Global-admin promo-code management panel

**Prerequisite:** M0 `DONE` (does not depend on M4, can run in parallel once schema exists).

**Objective:** let the platform owner generate/manage promo codes without touching the database
directly.

**Tasks:**
- New global-admin-only UI: create/list/toggle-active/deactivate promo codes, view redemptions.

**Verification criteria:**
- Create a code, confirm it validates correctly in M4's flow once M4 is done; `usedCount` increments
  on redemption; a redemption past `maxUses` or against an inactive/expired code is rejected
  server-side.

---

### Phase M6 — Landing page pricing + FAQ section

**Prerequisite:** M2 `DONE`, and `PREMIUM_UX_PLAN.md`'s **V0** `DONE` (token layer — this phase's
visual output should use the finalized typography/tokens, not be restyled twice).

**Objective:** the actual conversion surface — pricing data/logic wired to the M2 onboarding flow,
visual polish coordinated with `PREMIUM_UX_PLAN.md`'s V2.

**Tasks:**
- Pricing section: Standard vs Institution ("Popular" tag) per MD5, feature list beneath organized
  by role (student/faculty/coordinator/view-only capabilities).
- FAQ section directly below, 5–6 Q&As.
- Both tiers' CTA routes into M2's tier-mode-aware onboarding form.

**Verification criteria:**
- Clicking each tier's CTA lands on the correctly-moded onboarding form.
- Submitting from Institution mode correctly sets `requestedTier` and the row appears in
  `InstituteEnrolmentsPage`'s Institution/Awaiting Price section.

---

### Phase M7 — Platform hygiene (folded from `docs/FUTURE_PLANS.md`)

**Prerequisite:** none (independent of the rest of this track; can run anytime after M0).

**Objective:** two backend items already scoped in `docs/FUTURE_PLANS.md`, folded in here since this
track is already touching `AuditLog` heavily via new billing/promo/role-grant audit entries.

**Tasks:**
- AuditLog retention: add a long TTL (2–3 years) or an export-to-R2-then-delete job (mirroring
  `Notification`'s D23 retention pattern), consolidate the 5 currently-overlapping indexes against
  the audit viewer's real query shapes (`services/auditService.ts`'s `buildAuditQuery`), and add a
  size guard on `before`/`after` in `audit()` (currently untyped `Mixed` with no cap).
- Stream `GET /meetings/:id/mom/file` (`apps/api/src/routes/meetings.ts:301`,
  `meetingService.getMomFileForUser`) from R2 instead of buffering the full PDF into memory —
  preserve the existing deliberate server-authenticated-pipeline behavior (D28/Phase 10: no
  presigned-URL bypass of the frontend canvas renderer), just stop buffering.
- Remove both items from `docs/FUTURE_PLANS.md` once done.

**Verification criteria:**
- AuditLog collection has an active TTL/purge mechanism; index count reduced without losing query
  coverage; `audit()` rejects/truncates an oversized `before`/`after` payload.
- MoM file download still requires the same auth path as today, but no longer buffers the full file
  into a `Buffer` before responding.

---

### Phase M8 — Security hardening & review pass

⚠ **Advisor consult required before this phase is marked `DONE`** — real money and tenant data now
flow through the app.

**Prerequisite:** M4 `DONE` (and ideally all other M-phases, since this is the pre-production gate
for the whole track).

**Objective:** a dedicated security pass before this track goes live in production.

**Tasks:**
- Run the `security-review` skill/command against the full diff introduced by this track.
- Verify explicitly: webhook signature checks, webhook idempotency, PCI-scope avoidance (confirm no
  card data ever touches our servers), rate limiting on every new public endpoint (OTP send/verify,
  payment creation, enrollment submission), server-side amount computation on every payment path,
  length caps on every new free-text field (CLAUDE.md standing rule), and `audit()` coverage on
  every new mutation (promo code create/redeem, institute-admin grant, billing state transitions).

**Verification criteria:**
- `security-review` findings resolved or explicitly accepted with rationale.
- Manual confirmation: a tampered webhook signature is rejected; a replayed webhook event id is a
  no-op; a client-submitted payment amount is ignored in favor of the server-computed one.
