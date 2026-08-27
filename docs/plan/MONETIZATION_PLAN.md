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
| `frozen-pending-dns` | payment success (either tier) | Full `AppLayout` + `Sidebar` shell with a **single nav item, "DNS Verification"** (a real page, not an overlay), plus Profile / Settings / the hosted Billing page reachable from the profile popover exactly as for an `active` institute-admin. Billing supports cancel + re-subscribe at the same tier while frozen. On verification the portal reloads into the full nav. **See MD15 / MD16 — this row supersedes the earlier "non-dismissable modal / visually present but inert" design.** | *(no other users exist yet — institute-admin enrolls them only after unlocking)* |
| `active` | DNS verification complete | Full portal. | Full portal. |
| `overdue` | Razorpay auto-debit failed, **or** the monthly cycle rolled over with no payment method on file | Full portal **+ persistent critical banner** ("payment failed / no payment method, N days to resolve"), critical alert email, in-app notification. **Not blocked** — the 2-day grace period is only meaningful if the institute keeps working during it. | Full portal, no banner (this is the admin's problem to resolve). |
| `suspended-non-payment` | grace period expired, no successful charge | **Billing page only** — the institute-admin must always retain a path to pay their way out, or a lockout becomes unrecoverable without manual intervention, the exact failure mode this plan exists to eliminate. | Full lockout screen ("access suspended, contact your institute admin"). |

Two traps a phase must not get backwards: **`overdue` blocks nothing**; **after lockout, institute-admin billing access lasts 7 days** (request resume/export only — no self-serve checkout). After the desk closes, restore is admin-issued `/resume/:token` until the 1-month legal hold ends.

---

## Locked decisions (do not re-ask)

| # | Decision |
|---|----------|
| MD1 | **`institute-admin` is a new persisted `UserRole` value**, tenant-scoped via `instituteId`. `coordinator` remains flag-derived (unchanged, MD9) — a deliberate divergence, since institute-admin's scoping boundary (a tenant) differs in kind from coordinator's (a track flag within one tenant). |
| MD2 | **Access is governed by `Institute.accessState`** per the state machine above. Payment gates creation of a frozen institute-admin account; DNS verification unlocks it; auto-debit failure never blocks access during the grace period; only grace-period expiry (or cycle-end after a scheduled cancel) triggers a full institute-wide lockout. After lockout the institute-admin retains **billing-page access for 7 days** (`billingDeskEndsAt`) to request restore or export — not unlimited billing access, and not self-serve checkout. After the desk closes, billing is locked too; global admin can still send a resume link or grant a 48h export until academic purge. |
| MD3 | **Two enrollment paths, both ending in the same state machine**: **Standard** tier pays immediately as part of the onboarding form (fixed price, self-serve, no admin involvement) and lands in `frozen-pending-dns` right after payment. **Institution** tier submits a request with no payment yet; the platform owner manually sets a custom price and approves-for-payment in the redesigned `InstituteEnrolmentsPage`, which emails a tokenized payment link; once paid, it lands in the identical `frozen-pending-dns` state and unlocks the same way. |
| MD4 | **Billing is monthly and auto-recurring via Razorpay Subscriptions** (UPI Autopay / eNACH / card mandate) — not manual. The cycle is a rolling **30/31-day period computed dynamically from the subscription's start date** (Razorpay's monthly-interval anniversary billing), *not* anchored to calendar-month start. On charge failure **or** a cycle rollover with no payment method on file: critical email + in-app notification, 2-day grace period (`overdue`, not blocked), then `suspended-non-payment` if unresolved. After lockout: **7-day request desk**, then **1-month** academic legal hold (not 90 days); resume is admin-gated (`/resume/:token`); export is a 48h Control Panel grant, not a JSON dump. During a scheduled cancel, **Keep subscription** creates a **new** Razorpay sub with `start_at = nextBillingDate` (no plan charge today); after Autopay auth, ColabHub follows the new sub and clears `cancelAtCycleEnd`. ⚠ Execution-time reality (M4): RBI's e-mandate rules require additional-factor authentication per debit above ₹15,000 on card/UPI Autopay rails — ₹40,000+GST will **not** silently auto-debit there; **eNACH (bank mandate)** is the rail that reliably works at this amount. Verify current limits against Razorpay's docs during M4 and steer the payment-method UI accordingly. |
| MD5 | **Tiers: "Standard" (≤3,000 seats, fixed ₹40,000/month + GST) and "Institution" (>3,000 seats, custom price set manually per deal, no self-serve price shown, "Popular" tag).** |
| MD6 | **Seats = all active users combined** (students + faculty + coordinators + view-only), capped at 3,000 for Standard — and **enforced server-side on every user-creation path** (eligibility bulk upload, admin add-user, and domain-match auto-provisioning at first login), not just displayed. Graceful UX: warn as the cap approaches, clear error + Institution-tier upsell at the cap (M1). |
| MD7 | **`institute-admin` gets an institute-locked subset of today's global-admin surfaces**: Term Plan, Eligibility Upload, Control Panel, Notification Rules, a single-institute-scoped Master-Control-style view, and the new Billing page. Explicitly **excludes** Institute Enrolments and Feedback. Enforced server-side per route (G14-style re-derive), never client-side-only. |
| MD8 | **Promo codes**: percent-or-flat discount, max-uses or single-use, expiry date, optional tier restriction, and an **active/inactive toggle** the platform owner can flip without deleting the code. Discount applies to the **first billing cycle only**, never a permanent recurring discount — a manually-shared code that silently discounts forever is an unrecoverable revenue leak. (Execution-time task: confirm Razorpay Subscriptions' API supports a first-cycle-only discount cleanly; if not, apply as a one-time credit/adjustment on the first invoice instead.) Generated manually via a small global-admin panel; redemption recorded on `Institute`. |
| MD9 | **Coordinator scoping is unchanged (D10, no schema change)**: `coordinatorProjectTypeId` unset = all tracks, set = exactly one. The institute-admin's user-management UI (M3) must present this as an explicit, legible choice — "all tracks" vs. a single-track picker. The "several-but-not-all tracks" case maps to "all tracks" — a documented, accepted over-grant (the institute-admin above is the real authority boundary). If a real need emerges later, evolve `coordinatorProjectTypeId` into an array in its own phase rather than bolting a workaround into M3's UI. |
| MD10 | **Email OTP for onboarding-form verification mirrors `InstitutePocOtpVerification.ts` exactly** (salted hash, TTL self-delete, 5-attempt cap) as a sibling model (`InstitutePocEmailOtpVerification`), not a new one-off scheme. |
| MD11 | **We generate our own itemized invoice, always — never rely on Razorpay's receipt alone.** Razorpay only ever sees and receipts the final charged amount (e.g. ₹800); it has no concept of "Subtotal ₹1,000 − Promo ₹200 = ₹800." Every payment (both tiers, with or without a promo code) gets our own itemized invoice record (subtotal, discount line if any, tax, total) generated server-side and attached to the payment-receipt email, independent of whatever Razorpay's own standard receipt shows. |
| MD12 | **Invoice addressing is a reimbursement-proof document**: the payer is typically a faculty member paying personally and claiming reimbursement, so the invoice must prove two things simultaneously — **who paid** (the user's name/email/mobile, shown as payment details) and **who the legal tax transaction belongs to** (the addressee). The onboarding form asks a **"bill to university (for reimbursement)?" checkbox**: if **yes** (the default expectation), University Legal Name + **University GSTIN (mandatory, regex-validated — 15-char GSTIN format, server-side validation as source of truth)** + University Billing Address (full official campus address, structured with state — the state drives CGST/SGST vs. IGST) are required, and the invoice is addressed to the university; if **no** (opt-out), the user's own address is collected instead and the invoice is addressed to the individual. Our **provider-side GSTIN/legal details appear on every invoice** (from env/config — `PROVIDER_GSTIN`, `PROVIDER_LEGAL_NAME`, `PROVIDER_ADDRESS` — never hardcoded). Tax split: CGST+SGST when the addressee's state matches the provider's, IGST otherwise. Issued invoices are **immutable point-in-time snapshots** — addressee/GSTIN details are copied onto the `PaymentRecord` at generation time, never re-derived from the live `Institute` later; billing-detail edits (Billing page, M3) affect future invoices only. Graceful edge case: a GSTIN's first two digits encode its state — cross-check against the billing address state and surface a mismatch as a clear inline error, not a silent acceptance or a 500. |
| MD13 | **Exactly one institute-admin per institute, enforced server-side — with transfer, not duplication, as the institute-side path.** The self-serve flow creates one; no institute-side action can ever *increase* the count. The scoped user-management view (M3) offers "institute-admin" as a role-change option, but assigning it is an **atomic transfer**: the target is promoted and the acting institute-admin is simultaneously demoted to `faculty` in the same server-side operation (never a window with two, never a window with zero). The actor's client then forces an **immediate full-page hard refresh** so their session re-derives as faculty on the spot — no lingering admin UI. **Students can never be institute-admin** (server-side validation, not just a filtered dropdown). The only path to more than one institute-admin is the **global admin** manually assigning additional ones from global Master Control — deliberate, audited, and warned ("this institute will have N institute-admins"); if manually-assigned extras exist, a transfer by one of them still only swaps that one actor for the target (count unchanged). **Every role mutation from the institute-admin console is institute-scoped**: the target user's `instituteId` must match the actor's, re-derived server-side per request — cross-institute role changes are impossible even by direct API call. Graceful edge cases: transfer-to-self is rejected as a no-op; transfer to a student or to a user of another institute is rejected with a specific error; a global admin demoting the *only* institute-admin gets an explicit "this institute will be left with no admin" warning before proceeding; on any role change, the auth-context cache is invalidated so the old role dies immediately, not at TTL expiry. |
| MD14 | **An institute-admin can also hold the coordinator flag — dual-role, switchable dashboard, additive not substitutive.** `isCoordinator` (D10's existing faculty flag) becomes settable when `role === 'institute-admin'` too, granted either by the **global admin** (Master Control's User Management edit-role modal — a dedicated "Also grant Coordinator access" checkbox, shown only when the selected role is `institute-admin`; never the pre-existing `'coordinator'` pseudo-role in the role dropdown, which coerces base role to `faculty` and would wrongly demote them) or by the **institute-admin themselves** (a self-service toggle in their own Sidebar profile menu — "Become a Coordinator" / "Remove Coordinator Access" — always self-targeted, no institute-admin approval needed since it only ever expands or contracts their *own* access). Critically, `role` is **never coerced to `'coordinator'`** the way it is for faculty (`roleService.ts`'s `getAuthContext`): MD13's admin-count invariant is a literal `role: 'institute-admin'` query, and `auth.ts`'s billing-desk/export-grant gates key off that literal role too — coercing it away would silently zero both. Instead every RBAC layer that special-cases `'coordinator'` (the `authorize()` fallback, `rbacGuard`, `facultyGuard`, `getUserPermissions`) additionally honors `isCoordinator` when the base role is `institute-admin`, so **both capabilities are authorized simultaneously at all times** — which dashboard is "active" (Sidebar's "Switch to Coordinator" / "Switch to Admin") is a **pure client-side view preference** (localStorage, keyed by user id), never sent to the server, never part of the JWT, and never a security boundary; a bookmarked coordinator-only or institute-admin-only route works regardless of which dashboard is currently displayed. **MD13's transfer is per-role, not per-person**: `transferInstituteAdmin` swaps only the `role` field — `isCoordinator` is deliberately left untouched on both sides, so an actor who was institute-admin-and-coordinator remains a plain coordinator after demoting to faculty (never falls all the way to bare faculty), and a target who was already a faculty-coordinator is immediately dual-role the instant they become institute-admin, with no separate grant needed. Graceful edge cases: toggling the flag off while "Coordinator" is the active dashboard snaps the view back to "Institute Admin" rather than stranding it; the self-service and global-admin endpoints are both idempotent no-ops when the flag already matches the requested value; only `faculty` and `institute-admin` can ever carry the flag (student/view-only/admin reject it server-side, not just via a hidden UI). |
| MD15 | **The `frozen-pending-dns` dashboard is a real shell, not a blocking overlay** (supersedes the MD2 state-machine row's original "non-dismissable modal / visually present but inert" wording). While `accessState === 'frozen-pending-dns'`, an `institute-admin` gets the full `AppLayout` + `Sidebar` chrome, but the nav list is a **single item, "DNS Verification"**, routing to a **dedicated page** — never a `fixed inset-0` modal (that overlay pattern is what caused the M3.2 Sign-Out bug). Profile, Settings, and the hosted new-tab Billing page (from the Sidebar profile popover) are reachable exactly as for an `active` institute-admin. On verification success the page calls `window.location.reload()`; the session re-derives `active` and the full nav appears — same forced-hard-refresh precedent as MD13. **Server-side** (`middleware/auth.ts`'s `accessState` gate): `frozen-pending-dns` is added to the billing-route exemption for `institute-admin` (joining `suspended-non-payment` / `cancelled` — exact `/api/v1/billing` prefix, still minus `/webhook`), plus an **exact-path** exemption for the profile read/update endpoints only — never a `/api/v1/users` prefix open (it would drag in mobile-OTP / calendar routes). Some profile sub-features (Calendar connect) may stay disabled while frozen; acceptable. Frontend gating stays presentation-only; the server gate is the boundary. |
| MD16 | **Billing actions available while `frozen-pending-dns`: cancel and re-subscribe at the same tier only — no tier change before the institute has ever reached `active`.** `POST /billing/cancel` already treats `frozen-pending-dns` as portal-access-holding (`hasPortalAccess()`), so a cancel there schedules `cancelAtCycleEnd` and honors access until `nextBillingDate` (within which DNS may still be completed, or the institute walks away); re-subscribe rides the existing honor-period continuation-checkout path. Execution-time verification: the DNS-verification-deadline lockout path and the scheduled-cancel lockout path **must not both be able to fire** on one institute (double `accessState` transition) — add a test. |
| MD17 | **Plan changes: upgrades take effect immediately, downgrades at cycle end; neither is prorated.** Industry-norm split (Stripe / Chargebee): an upgrade is value the customer wants now and will pay for again; a downgrade must not claw back what was already paid. **No proration in either direction** — MD11 makes every invoice ours to generate, and a prorated credit/charge line needs a new invoice line type + partial-period tax path this decision deliberately avoids. **Upgrade (Standard → Institution)**: default is **immediate** — on the institute-admin's authorization of the new Institution mandate, a **new** Institution subscription is created that charges cycle-1 now (same addon + `start_at` mechanism as onboarding, at the owner-approved custom price), then `razorpaySubscriptionId` is swapped, then the **old** Standard subscription is cancelled. **Strict ordering: create + authorize the new sub and populate `formerRazorpaySubscriptionIds` *before* cancelling the old one** — if the new mandate authorization is abandoned, the institute must still have its old subscription and access, so a failed upgrade is harmless rather than a lockout. The unused remainder of the current Standard cycle is **forfeited, not credited** — disclosed explicitly at the confirm step ("your Standard cycle has N days left; upgrading now starts a fresh Institution cycle and those days are not credited"). A customer who prefers not to pay again mid-cycle may instead choose **schedule at renewal** (new sub with `start_at = nextBillingDate`, no charge today — the same mechanism as a downgrade). **Downgrade (Institution → Standard)**: always **cycle end**, never immediate, never refunded — the institute keeps the Institution tier it already paid for until `nextBillingDate`, then the new Standard subscription takes over. One step, no approval (Standard price is fixed). ⚠ **The webhook `frozen-pending-dns` transition fires on `subscription.charged` with `paid_count === 1`** — an immediate upgrade produces exactly that event shape on the new sub for an institute that is **already `active`**. `handleSubscriptionCharged` MUST NOT re-freeze a past-first-activation institute (guard on `firstActivatedAt`, from the lockout-export track); a re-freeze would lock a verified institute behind a DNS challenge it already passed. The old sub's trailing `subscription.cancelled` must be a no-op post-swap (existing `formerRazorpaySubscriptionIds` precedent). This is the highest-severity item in this sub-track — cover it with an explicit test. |
| MD18 | **A tier change uses its own `pendingReplacement` sub-doc with its own subscription-id pointer — deliberately NOT `continuationSubscriptionId` / `cancelAtCycleEnd` / any honor-period field** (revised at execution time from the original "shared pointer + discriminator" wording). `isContinuationPendingAuth` is `!!continuationSubscriptionId && !isLockedOut`, and `POST /billing/checkout` routes off `isHonorPeriod \|\| isContinuationPendingAuth` into `createContinuationCheckout` — reusing `continuationSubscriptionId` for a plan change would make the ordinary checkout button mint a *third* subscription (the stale-pointer bug class M8 closed). A **separate field keeps plan-change state invisible to every honor-period predicate**, so none of them need auditing. Shape: `pendingReplacement = { kind: 'plan-change', direction: 'upgrade' \| 'downgrade', targetPlan, effectiveMode: 'immediate' \| 'cycle-end', targetPricePaise?, targetSeatLimit?, targetRazorpayPlanId?, newSubscriptionId?, expectedStudentCount?, expectedFacultyCount?, note?, requestedAt, approvedAt?, authorizedAt?, oldSubCancelScheduledAt? }`. **Mutual exclusion is enforced at the entry point**: `POST /billing/plan-change` is rejected when `continuationSubscriptionId` is set, `cancelAtCycleEnd` is true, the institute is locked out, `accessState !== 'active'`, or a `pendingReplacement` already exists. `findInstituteBySubscription` gains one `$or` term (`'pendingReplacement.newSubscriptionId'`); on the swap, `applyPlanChangeSwap` does former-id bookkeeping **before** the pointer swap (so the replaced sub's trailing `subscription.cancelled` is a no-op) and moves `razorpaySubscriptionId` + `plan` + `seatLimit` + `adminSetPrice` + `razorpayPlanId` + `recurringCycleAmounts` (+ clears `appliedPromoCode` — a promo never rides a tier change) in one save. An institute-admin may cancel a still-pending change before its effect point: the replacement sub is cancelled → `subscription.cancelled` clears `pendingReplacement`, the current plan retained. |
| MD19 | **Seat cap (MD6) is enforced at plan-change time, both directions, and re-derived at effect time for scheduled downgrades.** A downgrade to Standard is **refused at scheduling time** if the institute's current active-user count (MD6's combined definition) exceeds 3,000 — with the actual count in the error message and an "Institution keeps you covered" framing, not a bare rejection. A **scheduled** downgrade is **re-checked at its cycle-end effect point** (in `gracePeriodJob.ts`, alongside the existing scheduled-cancel expiry run every 15 minutes — **not** a new job): if the institute is now over 3,000, the downgrade is auto-cancelled, the Institution subscription retained, and both the institute-admin and the platform owner notified. MD6 enforces the cap only on user-*creation* paths, so without this re-check a downgrade could strand an institute permanently over cap with no enforcement path. On an **upgrade**, `seatLimit` is raised to the Institution value **atomically with the `plan` swap** (MD18) — never left at 3,000. |
| MD20 | **The Institution upgrade request is a server-computed delta-form + owner approval, reusing the Enrolments console — never a re-run of the onboarding wizard, never a re-OTP.** An authenticated `institute-admin` requesting an upgrade fills **only the fields Standard onboarding omitted** — expected student / faculty ranges (`expectedStudentCount` / `expectedFacultyCount`) — plus an optional justification note. The required-field list is computed **server-side** (`GET /billing/plan-change/requirements`, derived from unset fields on the `Institute` doc) so it never drifts from the wizard. The request surfaces in `InstituteEnrolmentsPage` as a **new stage in the existing staged ops console** (the lockout-export rebuild) — not a second approval queue. The platform owner sets `adminSetPrice` and approves, which creates the Institution Razorpay `Plan` (per M4's Institution-tier design) and notifies the institute-admin to authorize the new mandate (MD17's immediate path). **After lockout (`suspended-non-payment` / `cancelled`) a tier change is only possible through the admin-issued `/resume/:token`**, where the owner sets the target tier / price — there is no self-serve tier picker for a locked institute (preserves the M8 "no self-serve checkout after lockout" invariant the legal pages assert). |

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

**Account status (2026-08-14):** Razorpay business account created, GSTIN obtained, KYC/business
verification submitted and **under review** (Live mode not yet available). Test-mode API key +
secret already issued and usable immediately — M4 can be built and fully exercised in test mode
today. **Going live is a pure env-var swap, no code change**: `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`
get replaced with the Live-mode pair on Render once KYC clears. Two things are **not** automatic and
need doing on the Razorpay Dashboard itself when that happens, not just an env update:
- **Webhooks are configured separately per mode** (Test/Live toggle, top-left of the Dashboard) —
  the Test-mode webhook set up for local/staging verification does **not** carry over. A new Live
  webhook (URL + selected events + secret) must be created under Live mode, and its secret becomes
  the production `RAZORPAY_WEBHOOK_SECRET` (distinct from the test one).
- **Recurring-payment rails need their own enablement.** Card Recurring in particular is gated
  behind a Razorpay Relationship Manager, not self-serve toggle-on — confirm with them whether
  eNACH (the rail MD4 lands on for reliably auto-debiting ₹40,000+GST above the ₹15,000 AFA-free
  threshold) is active on the account before M4's live cutover, since it may need a separate
  activation request. Do this early — it can have its own turnaround time, independent of the core
  KYC review.
- Settlement bank account (for receiving payouts) is part of the same KYC/activation flow — confirm
  it's on file once approved, nothing to configure in our code either way.
- Multiple payment methods (cards/UPI/netbanking/wallets) are **not separate integrations** — one
  Razorpay Checkout/Payment Element surfaces whichever methods are enabled on the account by
  default. Nothing extra to build or toggle for non-recurring one-off methods; only the recurring
  rail above needs explicit enablement.
- Our own itemized invoice generation (MD11/MD12) is entirely our code (`PaymentRecord` +
  server-side template) — Razorpay's dashboard has no role in it. Razorpay's own receipts are a
  separate, unrelated document we deliberately don't rely on (MD11).

**Resolved design (verified 2026-08-14 against Razorpay's own test-mode API — advisor-reviewed,
see below for what's still open):**
- **One Subscription object implements both the first-cycle discount (MD8) and the rolling
  billing anchor (MD4) — no dashboard-only Offers, no plan-swap timing tricks.** Confirmed live
  against the test account: `POST /v1/subscriptions` accepts `start_at` (a future Unix timestamp —
  becomes cycle 2's `charge_at`, i.e. the subscription's own recurring anniversary, satisfying
  MD4's "rolling 30/31-day period from the subscription's start date") **and** an `addons` array
  (`[{ item: { amount, currency: 'INR', name } }]`) whose amount is charged **once**, immediately,
  as part of the customer's authentication transaction — this is cycle 1. The `Plan`'s own
  `item.amount` (server-created, full price) is what bills automatically from `charge_at` onward,
  so cycle 2+ is always full price with zero extra code. Concretely: `addons[0].item.amount` =
  our server-computed `subtotal − discount + tax` (paise) for cycle 1; the `Plan.item.amount` =
  `subtotal + tax` (paise, no discount) for every cycle after. **Razorpay Offers were checked and
  ruled out**: `POST /v1/offers` doesn't exist — Offers are dashboard-only, redemption-linked via
  `offer_id`, incompatible with our dynamically-admin-generated `PromoCode` model (M5).
- **`accessState` → `frozen-pending-dns` is capture-driven, not authorization-driven**: the
  webhook handler transitions on `subscription.charged` (which carries `payload.payment.entity` at
  `status: 'captured'`) with `payload.subscription.entity.paid_count === 1` identifying it as the
  cycle-1/addon charge specifically — never on `subscription.activated` (mandate authorized, not
  necessarily captured). This makes the transition correct regardless of whether the chosen payment
  rail settles synchronously (card/UPI) or asynchronously (bank-mandate rails) — MD3's "Standard
  lands in `frozen-pending-dns` right after payment" is satisfied either way, just at different
  real-world latency depending on the rail the customer picked.
- **Institution tier**: create one Razorpay `Plan` per institute, server-side, at the moment the
  platform owner approves-for-payment (`adminSetPrice` is final by then) — `POST /v1/plans` is
  confirmed API-creatable (unlike Offers). Store the id as a new `Institute.razorpayPlanId?: string`
  field (M4-owned, same no-surprise-default posture as the other M0 billing fields).
- **Real webhook payload shapes** (captured from Razorpay's own docs, not invented, since a wrong
  guess here fails silently in production): `subscription.charged` and `subscription.completed`
  both carry `payload.subscription.entity` (`id`, `status`, `paid_count`, `charge_at`,
  `remaining_count`, `total_count`, `current_start`, `current_end`) **and** `payload.payment.entity`
  (`id`, `amount`, `status`, `order_id`, `invoice_id`, `method`). `subscription.pending` (single
  failed charge attempt, awaiting retry — maps to `overdue`) and `subscription.halted`
  (`auth_attempts` exhausted, no more retries — maps to the grace-period-then-`suspended-non-payment`
  path) carry `payload.subscription.entity` only, no payment object. Build the handler and its test
  fixtures directly against these shapes.
- **`subscription.completed` needs an explicit state-machine arm** (currently unmodeled in MD4):
  fires when `remaining_count` hits 0. Monthly's Razorpay-side max `total_count` is 1200 (100
  years) — use that ceiling so it's not a realistic near-term event, but the handler must still do
  something sane (alert + treat as `suspended-non-payment`-equivalent, since no further auto-billing
  will occur) rather than silently ignore an event type it doesn't recognize.
- **Money is integer paise, everywhere** — `PaymentRecord.subtotal/discountAmount/taxAmount.*/total`
  and `Institute.adminSetPrice` are all paise (document this on each field; Razorpay's amount fields
  already are). Compute the GST split by rounding the *total* tax first, then splitting
  CGST/SGST off that integer (`cgst = Math.floor(tax / 2); sgst = tax - cgst`) — never round each
  half independently — so `subtotal − discount + cgst + sgst + igst === total` holds exactly; assert
  this identity in a test.
- **New `RazorpayWebhookEvent` model** for dedupe: unique index on Razorpay's event id, TTL-bounded
  (same retention discipline as this repo's other TTL collections) — `PaymentRecord` has no natural
  event-id field and none of the existing models fit.
- **Billing routes are exempted from the `accessState` gate for institute-admin only while the 7-day billing desk is open** (or a live resume token / export grant) — MD2 as amended: lockout does not grant unlimited billing access. After the desk, billing 403s except the webhook.
- **Open items — block live cutover, not this phase's test-mode build** (record here so a cold
  session doesn't re-derive the need to ask): (1) whether an eNACH-authorized subscription's
  addon-funded authentication transaction captures synchronously or only after bank confirmation —
  ask the Relationship Manager directly; the capture-driven design above is correct either way, this
  only affects how long a real customer waits. (2) whether the authentication transaction itself
  (carrying the full cycle-1 addon amount, e.g. ₹47,200 — above the ₹15,000 AFA-free threshold) is
  itself subject to AFA on card/UPI rails; if so, eNACH may be the *only* viable rail even at
  signup, not just for recurring debits, which would narrow the checkout's payment-method UI.
  Verify with Razorpay support before enabling non-eNACH methods live.

**Tasks:**
- Build a custom split-layout checkout (Stripe-style: cost/tax/promo-code breakdown on one side,
  Razorpay's own secure payment element for card/UPI/netbanking on the other). Actual card data
  entry stays inside Razorpay's component — never custom-built, to stay out of PCI scope. **M2/M4
  sequencing**: M4 runs before M2's onboarding form exists, but the checkout doesn't actually
  depend on M2's React component — it resolves its pre-filled display fields **server-side** from
  the `Institute` document (every MD12 field — `legalName`, `gstin`, `billingAddress`,
  `payerAddress`, `billToUniversity` — already exists there from M0). Build the checkout as a
  self-contained page keyed by an institute/checkout-session id; wire one throwaway (admin-only or
  tokenized) entry point for this phase's own verification, which M2 replaces with the real
  post-form handoff — don't build a placeholder form, that's the part that's actually throwaway.
- The checkout **displays, pre-filled and non-editable**, two sections sourced from the `Institute`
  document (edits happen by going back to the form, not inline — the checkout is a confirmation
  surface): **User Personal Details** (for account & payment verification: full name, email,
  mobile — all already OTP-verified) and **University Details** (for tax compliance: University
  Legal Name, University GSTIN, University Billing Address — the state within it drives CGST/SGST
  vs. IGST), or the user's own address block when they opted out of reimbursement billing (MD12).
- Server-side order/subscription creation with a **server-computed amount** — never trust a
  client-submitted price. Validate promo codes against `active`/expiry/`maxUses`/`tierRestriction`;
  apply the first-cycle-only discount via the `addons` mechanism above (MD8). Billing cycles are
  rolling 30/31-day periods from the subscription's `start_at` (Razorpay's monthly-interval
  anniversary billing — no calendar-month anchoring), per MD4.
- Generate our own itemized invoice (subtotal / promo discount line / tax / total) server-side at
  payment-success time, per MD11/MD12, for every payment regardless of tier or promo code. The
  template is a **reimbursement-proof document**: addressed to the university (legal name, GSTIN,
  billing address) — or to the individual on the opt-out path — while separately showing the
  payer's payment details (name, email, mobile, payment method/reference), so it simultaneously
  proves who paid and who the tax transaction belongs to. Provider details (`PROVIDER_GSTIN`,
  `PROVIDER_LEGAL_NAME`, `PROVIDER_ADDRESS` from env) on every invoice; CGST+SGST vs. IGST computed
  from the addressee's state vs. the provider's; sequential `ourInvoiceNumber`; all addressing
  fields snapshotted onto `PaymentRecord` at generation time (immutable thereafter).
- Webhook handler: **route registered with its own raw-body parser ahead of `app.ts`'s global
  `express.json()`** (same precedent as the existing `/api/v1/eligibility` override) — HMAC
  verification needs the exact byte stream, not a re-serialized JSON object. Verify the
  `X-Razorpay-Signature` HMAC against `RAZORPAY_WEBHOOK_SECRET`, dedupe via `RazorpayWebhookEvent`
  (idempotent), update `billingStatus`/`accessState`/`nextBillingDate`/`gracePeriodEndsAt`/
  `PaymentRecord` per the state machine (including the `subscription.completed` arm above). The
  route bypasses `authenticate` entirely (no user token — same free pass `/auth/me` already gets,
  don't build an exemption mechanism), but confirm it isn't caught by the global `userRateLimiter`
  (`app.ts`) — a Razorpay retry burst sharing one anonymous IP bucket returning 429 is a real
  failure mode. Every webhook-driven mutation calls `audit()` with `actor: null` (system actor) —
  `auditSafetyNet` is global and will flag an unaudited write otherwise.
- Failure path: critical alert email + in-app notification → `overdue` (not blocked) → 2-day grace
  → `suspended-non-payment` if unresolved. Add the new notification-template keys this needs
  (`renderTemplate` throws on an unknown key) and make sure the critical-alert template is not
  routed through digest mode (`SystemConfig.notificationChannels[key].emailMode`) — a digested
  grace-period email can arrive after the grace period has already ended. Implement the
  grace-expiry transition **twice over**: lazily (M1's per-request re-derivation computes
  `suspended-non-payment` from a past `gracePeriodEndsAt` — the enforcement authority, correct even
  if a job never runs) **and** via a scheduled job in the existing worker (`worker/jobs.ts`,
  alongside the D23 retention job) whose only role is sending the suspension notification/email at
  the moment of expiry — lazy derivation alone can't send an email.
- Env vars needed — Render (API): `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
  `RAZORPAY_WEBHOOK_SECRET`, plus the provider identity for invoices (MD12): `PROVIDER_GSTIN`,
  `PROVIDER_LEGAL_NAME`, and the provider's own address as **structured fields**
  (`PROVIDER_ADDRESS_LINE1`, `PROVIDER_ADDRESS_CITY`, `PROVIDER_ADDRESS_STATE`,
  `PROVIDER_ADDRESS_PIN` — split rather than one opaque string because `state` is compared directly
  against the addressee's state for CGST/SGST-vs-IGST, matching `IBillingAddress`'s own shape). All
  optional/log-only-when-absent in `config/environment.ts`, same pattern as
  `RESEND_API_KEY`/`TURNSTILE_SECRET` — dev/test environments without keys must not crash on boot.
  **No `VITE_RAZORPAY_KEY_ID` needed on Vercel** — `createCheckout`'s response already carries the
  public key id (`razorpayKeyId: config.RAZORPAY_KEY_ID`, a public value, safe over the wire) for
  the frontend to hand to Razorpay Checkout.js, so there's exactly one source of truth (Render's
  env) instead of two that could drift out of sync at a Test→Live cutover. The secret must never
  go in a `VITE_`-prefixed var regardless, since those compile into the client bundle.

**Verification criteria:**
- Test-mode subscription created via the real API (not mocked) confirming `addons` + `start_at`
  produce the expected split — verified via `GET /v1/invoices?subscription_id=...`: the
  subscription's pending invoice shows `line_items[0].type: 'addon'` at the addon amount (not the
  Plan's recurring amount) as `amount_due`, proving cycle 1 is genuinely priced independently of
  cycle 2+, not just that the API accepted the request parameters. A mock webhook (built from the
  captured real payload shapes above) correctly drives every state-machine transition
  (`frozen-pending-dns` unaffected by billing events, `active` → `overdue` →
  `suspended-non-payment` on simulated failures, back to `active` on a recovered payment,
  `subscription.completed` handled explicitly rather than ignored) — plus a real supertest pass
  through the actual route (not just the service function) proving the `suspended-non-payment`
  billing-page exemption below.
- Promo code correctly discounts the server-computed amount and rejects expired/exhausted/inactive
  codes; a tampered client-submitted amount is rejected server-side.
- The paise/tax-split identity (`subtotal − discount + cgst + sgst + igst === total`) holds exactly
  in a test, not just visually.
- Our itemized invoice is generated and attached for every test payment, discounted or not — and
  addressed correctly: university-addressed with GSTIN + payer details when `billToUniversity`,
  individually-addressed on the opt-out path; CGST+SGST for a same-state test addressee, IGST for a
  different-state one; a GSTIN whose embedded state code contradicts the billing-address state is
  rejected with a clear inline error at form time, never accepted silently.
- An institute-admin under `suspended-non-payment` can still reach the Billing page; every other
  route stays blocked.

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
- **Turn off secret-bearing log-only fallbacks before this track is considered production-hardened.**
  `emailAdapter.ts`'s `LogOnlyEmailAdapter` and `smsOtpAdapter.ts`'s equivalent log the full email
  body — including mobile/email OTP codes and (as of the M2 hardening pass) each self-serve
  submission's resume link — at `info` level whenever `RESEND_API_KEY`/the SMS provider isn't
  configured. This is a deliberate, temporary stopgap (Render logs are the only way to retrieve an
  OTP/resume link with no provider wired up), not standard practice: production logs aren't a
  secrets-safe surface. Once Resend (and the SMS provider) are actually configured in production,
  either remove the log-only body logging entirely or gate it behind a non-production check.

**Verification criteria:**
- `security-review` findings resolved or explicitly accepted with rationale.
- Manual confirmation: a tampered webhook signature is rejected; a replayed webhook event id is a
  no-op; a client-submitted payment amount is ignored in favor of the server-computed one.
