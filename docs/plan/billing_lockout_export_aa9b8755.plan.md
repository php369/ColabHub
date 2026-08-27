---
name: Billing lockout export
overview: Replace the 90-day self-serve resume/export model with a 7-day request desk and 1-month legal hold, Cursor-style “add payment method / no charge until cycle end” during a scheduled cancel, a full Enrolments redesign, a Resend-thrifty notification-channel redesign (digest removed), and an evidence-log audit against MONETIZATION_PLAN.md.
todos:
  - id: lifecycle-model
    content: "Rewrite lockout: 7-day billing desk, 30-day legal hold, request/approve resume+export, remove JSON dump and self-serve locked checkout; update legal + MD2/MD4"
    status: completed
  - id: honor-payment-method
    content: "Honor-period Keep subscription: delayed replacement sub; on Autopay auth switch Institute to the new sub, clear cancel flags, ignore old-sub webhooks, and never lock/email-ended across a start_at skew gap"
    status: completed
  - id: billing-ux
    content: Same-tab billing/invoice; show honor-until plan while cancel-at-cycle-end; request CTAs after lockout
    status: completed
  - id: enrolments-admin
    content: Full Enrolments redesign (FRONTEND_DESIGN_GUIDE); pending requests; resume/export until purge; DNS bypass until first active
    status: completed
  - id: export-hub
    content: Expand Control Panel exports; institute-admin + grant-only; audit Download overflow; keep audit on Master Control
    status: completed
  - id: login-lockout
    content: Login to /billing during desk; export-only shell; last-7-days cancel banners + in-app for all roles
    status: completed
  - id: notification-channels
    content: Kill digest; email-only vs in-app-only vs both defaults; redesign Notification Channels page (grouped human labels, larger type, no raw keys)
    status: completed
  - id: verify
    content: API tests + typecheck; prompt Render commit before 5173
    status: completed
  - id: legal-full-pass
    content: Full TOS/Privacy/Cancellation/Refund rewrite to match shipped product; add missing processors (MSG91+DLT, Razorpay, Turnstile); drop 90-day/self-serve-export legacy
    status: completed
  - id: evidence-log
    content: After implementation, audit every payment-related file vs MONETIZATION_PLAN.md and append all differences to MONETIZATION_STATUS.md evidence
    status: completed
isProject: false
---

# Billing lockout, exports, Enrolments, and notifications

## What your notes mean (locked)

1. **During a scheduled cancel (they still have access), keep a way to continue billing** — Cursor/OpenAI-style: add/restore a payment method **now**, **do not charge until the current cycle ends**. After lockout, still **no self-serve checkout**; resume is only via your `/resume/:token`.
2. **Enrolments is not a few extra buttons.** Rebuild the **entire page** (layout, hierarchy, states) to a professional SaaS ops console. Read [docs/design/FRONTEND_DESIGN_GUIDE.md](docs/design/FRONTEND_DESIGN_GUIDE.md) first — if the diff is “old page + new classes”, start over.
3. **Notifications:** Resend is costly; in-app is cheap. Not every event gets both channels. Kill daily digest. OTP must never be in-app. Institute-admins must not see raw keys like `panel.duty-removed`. Redesign the Channels page.
4. **After the work ships:** walk every payment-related file vs [docs/plan/MONETIZATION_PLAN.md](docs/plan/MONETIZATION_PLAN.md) and **append every difference** to the evidence log in [docs/plan/MONETIZATION_STATUS.md](docs/plan/MONETIZATION_STATUS.md).

---

## Honor-period payment method (Cursor-style, Razorpay-honest)

**Yes for the university. No on the same Razorpay object.** Razorpay’s cancel API is explicit: *once cancelled, you cannot renew or reactivate that subscription* — including `cancel_at_cycle_end` (it only delays the `cancelled` status until cycle end; there is no uncancel). Stripe/Cursor keep one subscription and flip `cancel_at_period_end`. We cannot do that.

**What we can do (locked):** after they cancel during the paid cycle, **Add payment method** creates a **new** Razorpay subscription with `start_at = nextBillingDate` and **no addon**. They authorize Autopay **now**. The **plan charge** is the first invoice of that new sub, on the date the old cycle would have renewed. Portal access never gaps if they complete this before `nextBillingDate`. This is not a second overlapping monthly bill.

```mermaid
flowchart TD
  cancel[Cancel during paid cycle]
  cancel --> honor[Access continues until nextBillingDate]
  honor --> addPay[Add payment method]
  addPay --> newSub["New Razorpay sub start_at = nextBillingDate no addon"]
  newSub --> auth[Authorize Autopay now]
  auth --> wait[No plan charge today]
  wait --> charge[First plan charge at cycle end]
  honor -->|they do nothing| lock[Lockout at cycle end]
```

**Locked implementation**

- Button: **Keep subscription** / **Add payment method**. Never “Set up payment” / “No active subscription” while the honor period is live.
- Subcopy: **You will not be charged the plan amount today. The next charge is on {nextBillingDate}.**
- Razorpay may still take a **₹0/₹1 mandate authentication** at checkout (UPI Autopay / eNACH requirement). That is not a month of ColabHub. Copy must distinguish auth vs plan charge.
- Never `start_at=now`, never a cycle-1 addon on this path.
- Do not attempt to uncancel the old sub (API does not exist). Leave it to die at cycle end; the new sub takes over.
- After lockout: **no** this button. Restore is only the approved resume link.

### Handoff: backend must follow the new sub (no false “subscription ended”)

Today that would happen. [getEffectiveAccessState](apps/api/src/services/instituteService.ts) treats `cancelAtCycleEnd && nextBillingDate <= now` as `cancelled`. [runScheduledCancelExpiry](apps/api/src/services/paymentGateway/gracePeriodJob.ts) then emails `billing.subscription-cancelled`. Billing UI uses `cancelAtCycleEnd` for “set to end on {date}”. The Institute comment even says `cancelAtCycleEnd` is **never set back to false**. All of that is wrong once they keep the plan.

**Canonical rule:** after the new Autopay is **authorized**, ColabHub’s source of truth is the **new** subscription. The old Razorpay object is history. Access, banners, emails, and jobs must not mention ending.

```mermaid
flowchart TD
  checkout[Checkout creates NEW sub]
  checkout --> pending["continuationSubscriptionId only cancel flags still on"]
  pending -->|user abandons| ending[Keep ending banners and last-7-days email]
  pending -->|Autopay authorized| switch["razorpaySubscriptionId = NEW clear cancelAtCycleEnd"]
  switch --> ignore[Old sub cancelled/completed webhooks are no-ops]
  switch --> live[Banners: next charge on date not access ending]
  live --> skew["If now is past old nextBillingDate but before NEW charge_at"]
  skew --> wait[Stay active wait for first invoice not lockout]
  wait -->|charged| nextCycle[Write new nextBillingDate]
  wait -->|charge failed| overdue[MD4 overdue not cancelled]
```

**When checkout is created (not yet authorized)**

- Store `continuationSubscriptionId` + `continuationStartsAt`. Do **not** move `razorpaySubscriptionId` yet (a `created` sub must not overwrite `nextBillingDate` via GET /billing’s live sync).
- `cancelAtCycleEnd` stays true. Ending banner and last-7-days notice stay — they have not actually continued.
- Abandoned `created` subs: expire/cancel on Razorpay if they never authenticate; do not treat them as continuation.

**When Autopay on the NEW sub is authorized** (`subscription.authenticated` / first non-plan auth payment — **not** the later plan `subscription.charged`)

- Push current id onto `formerRazorpaySubscriptionIds`.
- Set `razorpaySubscriptionId` = NEW. Clear `continuationSubscriptionId`.
- **Clear** `cancelAtCycleEnd`, `cancelReason`, and `cycleEndWarnedFor` (the model comment “never set back to false” is revoked).
- Keep `accessState` / `billingStatus` active (or frozen-pending-dns). Do **not** call `beginAccessLockout`.
- Keep `nextBillingDate` as the continuation start (`continuationStartsAt` / Razorpay `charge_at` of the new sub).
- In-app to institute-admin: subscription **continues**; next charge on {date}. No “ending” email.

**Old subscription webhooks after the switch**

- [findInstituteBySubscription](apps/api/src/services/paymentGateway/webhookService.ts) must resolve current **or** continuation **or** former ids.
- `subscription.cancelled` / `completed` on a **former** id: audit + ignore. Never lock, never `billing.subscription-cancelled`, never flip `cancelAtCycleEnd` back on.
- `subscription.cancelled` on the **current** id still means a real cancel of the live sub.

**Jobs, lazy gate, banners**

- `runScheduledCancelExpiry` and `getEffectiveAccessState`: do **not** derive `cancelled` when a continuation is authorized (`cancelAtCycleEnd` already false after switch). If a race leaves the flag set, also skip when `razorpaySubscriptionId` is the continuation sub.
- Last-7-days ending banner + `billing.access-ending-soon`: only if `cancelAtCycleEnd` and **no** authorized continuation.
- Upcoming-renewal reminder: after the switch it **should** fire against the new `nextBillingDate` (already skips `cancelAtCycleEnd`).

**Hours of lag between old end and new start**

Razorpay `start_at` is unix seconds; it may reject “now”, require a few minutes in the future, or charge later than `current_end`. A naive `nextBillingDate <= now` lockout would show “subscription ended” in that hole.

- Target `start_at = old current_end` (same instant). If Razorpay rejects, use `max(oldEnd, now + 5 minutes)` and store that as `continuationStartsAt` / `nextBillingDate`.
- **Access stays active** until the new sub’s first **plan** charge is seen, or until `continuationStartsAt + 6 hours` — whichever comes first as the wait cap. During that wait: no lockout shell, no ended email, no ending banner.
- If the first plan charge **fails**: MD4 overdue (2-day grace), not `cancelled`.
- If the wait cap passes with **no** mandate (checkout never completed): then scheduled cancel expiry runs as today.

**Tests (required)**

- Auth of continuation clears `cancelAtCycleEnd`; billing status shows next charge, not “ends on”.
- Old `subscription.cancelled` after switch does not lock or email.
- Job at `nextBillingDate` with continuation authorized does not end access.
- `nextBillingDate` 2 hours in the past, `continuationStartsAt` 2 hours in the future: still `active`.
- Continuation created but not authorized: ending banner still shows; lockout still happens at cycle end.

Files: [apps/api/src/services/paymentGateway/checkoutService.ts](apps/api/src/services/paymentGateway/checkoutService.ts), [razorpayGateway.ts](apps/api/src/services/paymentGateway/razorpayGateway.ts), [webhookService.ts](apps/api/src/services/paymentGateway/webhookService.ts), [gracePeriodJob.ts](apps/api/src/services/paymentGateway/gracePeriodJob.ts), [instituteService.ts](apps/api/src/services/instituteService.ts) (`getEffectiveAccessState`), [Institute.ts](apps/api/src/models/Institute.ts), [BillingPortalPage.tsx](apps/web/src/pages/billing/BillingPortalPage.tsx).

---

## Target access model (unchanged except payment button)

| Window | Everyone else | Institute-admin | Global admin |
| --- | --- | --- | --- |
| 2-day payment grace | Full portal | Full portal + banner | — |
| Voluntary cancel, last 7 days of paid cycle | Full portal + in-app | Full portal + banner + Keep subscription | — |
| After grace / cycle-end: **days 0–7** | Locked | **Billing only**; request resume or export; **no** self-serve pay; **no** JSON dump | Approve/deny; send resume; grant export |
| Days 8 → **1-month** legal hold | Locked | No billing; no new requests | Still resume/export until purge |
| After 1 month | Academic purge; invoices + audit kept | Same | Same |

No extra 2-day grace on voluntary cancel. Resume is always your link. Export grant = Exports page only, 48h.

---

## 1. Lifecycle rewrite (API + legal)

Amend MD2/MD4 in [docs/plan/MONETIZATION_PLAN.md](docs/plan/MONETIZATION_PLAN.md) and [docs/plan/MONETIZATION_STATUS.md](docs/plan/MONETIZATION_STATUS.md). Rewrite billing email copy that still says 90 days / “download from billing” in [templates.ts](apps/api/src/services/notifications/templates.ts). Public legal pages get a **full pass in §7** (not a one-paragraph retention patch).

In [billingLifecycle.ts](apps/api/src/services/paymentGateway/billingLifecycle.ts):

- `DATA_RETENTION_MS` → 30 days; `BILLING_DESK_MS` = 7 days (`billingDeskEndsAt`).
- Billing exemption in [auth.ts](apps/api/src/middleware/auth.ts) only while desk open **or** live `resumeToken` / `exportGrantExpiresAt`.
- After desk close: billing 403 except webhook.
- Remove `GET /billing/export`. Lock `/billing/checkout` when locked (`canResume` only via valid token).
- `POST /billing/request-resume` and `request-export` during the desk only.
- Enrolments: approve resume → mint token + email; keep send-resume-link for the full hold; grant export 48h.
- Last 7 days of cancel: banner **all roles** + in-app `billing.access-ending-soon`; dedupe with `cycleEndWarnedFor`.

---

## 2. Billing portal UX

Browsers cannot focus another dashboard tab. Same-tab only:

- Sidebar Billing: `Link to="/billing"` (drop `target="_blank"`).
- Return to dashboard: `navigate('/dashboard')`; hide when locked.
- Invoices: same-tab “Return to billing”; stop new-tab invoice links.

Honor-period empty-state bug: if `cancelAtCycleEnd` and access still active, show plan + **Access continues through {nextBillingDate}** even when `razorpaySubscriptionId` is gone — plus **Keep subscription** as above.

After lockout: status, invoices, Request restore / Request export only.

---

## 3. Enrolments — full page redesign

[InstituteEnrolmentsPage.tsx](apps/web/src/pages/admin/InstituteEnrolmentsPage.tsx) is a long table of mixed funnel + billing actions. Rebuild it as an ops console:

- Clear stages (awaiting price / payment / DNS / active / overdue / locked / purged), not a wall of badges.
- Pending resume/export requests as a first-class inbox (Approve / Dismiss).
- Row actions until purge: Send resume link, Grant export (48h).
- **DNS bypass** while `accessState !== 'active'`; read-only after first `active`. Server refuses later toggles.
- Larger type, scannable rows, no cramped icon soup.

---

## 4. Export hub

Keep audit CSV on Master Control only. Expand [ExportsPage](apps/web/src/pages/coordinator/ControlPanel/ExportsPage.tsx) + [exportService.ts](apps/api/src/services/exportService.ts). Allow `institute-admin` on `/api/v1/exports/*`. Grant-only users get that page with no sidebar.

v1 packs (CSV + XLSX, with identifiers): students, faculty, roster, marks (name/reg/email + DOM + total), groups, projects, applications, panels, term/windows.

Fix audit Download overflow in [SystemAuditLogsModule.tsx](apps/web/src/components/admin/master-control/SystemAuditLogsModule.tsx).

---

## 5. Lockout login + AppLayout

- Institute-admin + desk open: login → `/billing`.
- Desk closed + no grant: lockout, no billing CTA.
- Export grant: exports-only shell + Sign Out.
- Overdue banner: institute-admin only. Last-7-days cancel banner: **all roles**.

---

## 6. Notifications — kill digest, sensible channels, new UI

**Kill digest (your decision).** Remove `emailMode`, the Daily digest column, `digest.daily` from the admin surface, and the `notification-digest` worker in [apps/api/src/worker/jobs.ts](apps/api/src/worker/jobs.ts) / [digestService](apps/api/src/services/notifications/digestService.ts). Email is immediate or off. Update P8 tests that set `emailMode: 'digest'`.

**Forced routing (not toggles — hide or lock in the UI):**

- **Email only, never in-app:** `onboarding.email-otp` (no inbox/session yet), `enrollment.resume-link`, `enrollment.payment-link`, `billing.resume-link` (the link *is* the product).
- **Email + in-app, not disable-able for billing failures:** `billing.payment-failed`, `billing.suspended`, `billing.access-ending-soon`, `billing.access-revoked-*`, `billing.data-purged` (POC). Time-critical; digest was already dangerous here. *(2026-08-27: also `billing.resume-requested` / `billing.export-requested` — these notify ColabHub's global admins, not any institute, so the per-institute matrix has no bearing on them; locked so it can never gate them.)*
- **In-app only by default (save Resend):** almost all application / meeting / panel / group / carry-forward events, including `panel.duty-removed`, attendance, MoM, `system.test`. Institute-admin may turn **email on** for a group (e.g. “Meetings”) if they want it — not 44 independent raw keys as the primary UX.
- **Receipts:** `billing.payment-succeeded` → in-app + **email by default** (the email carries the itemized invoice, also on Billing). Unlocked — an admin can turn email off per institute. *(Superseded 2026-08-27: originally in-app-only / opt-in email; billing now emails by default across the whole group — see `channelPolicy.ts`'s `BILLING_BOTH_DEFAULT`, which also covers `billing.reactivated`, `billing.subscription-continued|cancelled|completed`, `billing.dns-unverified-ending`, `billing.payment-method-removed`.)*
- **Renewal reminder:** `billing.upcoming-renewal` → email to institute-admin only (one per cycle), not every user.

**Channels page redesign** ([NotificationChannelsPage.tsx](apps/web/src/pages/admin/NotificationChannelsPage.tsx)):

- Title: **Notifications**, not “Event Channel Matrix”.
- Grouped cards: Applications, Meetings, Panels, Billing, Enrollment, Deadlines — human titles + one-line “when this fires”.
- Per group: In portal / Email switches (and “locked” chips where the server forces a channel).
- Drop monospace keys as the row title; keep the key in a tooltip for you.
- Body text at `text-sm`/`text-base`, not `text-xs` soup. Keep the monthly Resend volume chip — it is the cost signal.
- Seed defaults in SystemConfig so a new institute does not email on every meeting edit.

---

## 7. Legal pages — full rewrite to match what we actually ship

Do this **after** the lifecycle, billing, export, and notification behavior is in code, so the pages describe the product that exists — not a second guess. Bump `LAST_UPDATED` on every legal page. Follow [docs/design/FRONTEND_DESIGN_GUIDE.md](docs/design/FRONTEND_DESIGN_GUIDE.md) (legal pages are already the reference implementation; rewrite **copy and structure**, do not restyle for its own sake).

**Confirmed gap today:** Privacy §12 lists Google, Vercel, Render, MongoDB Atlas, Cloudflare R2, and Resend. It does **not** list MSG91, DLT, Razorpay, or Cloudflare Turnstile. Retention still says **90 days** and **self-serve download from billing**. TOS §7 still says 90-day export/resume. Cancellation/Refund have the same legacy.

**Privacy** ([PrivacyPolicyPage.tsx](apps/web/src/pages/legal/PrivacyPolicyPage.tsx)) — read every section against live code:

- §3 collect: add mobile number (onboarding OTP), billing/GST/legal name/address, payment-method snapshots Razorpay returns (last4/VPA/bank — never full PAN), Turnstile tokens, DNS verification records.
- §9: emails are Resend; SMS OTP is MSG91. No marketing SMS.
- §11 retention: **1-month** legal hold, **7-day** request desk, export only if global admin grants it (not a JSON dump on billing). Invoices + audit kept.
- §12 processors — name who we actually use, and what they see:

| Provider | Why |
| --- | --- |
| Google | Sign-in + Calendar |
| Razorpay | Subscriptions, Autopay/eNACH/UPI/card, GST-adjacent payment records |
| MSG91 | SMS OTP to the institute POC mobile (Flow/templated SMS) |
| TRAI DLT | Not a vendor. India requires SMS templates on the DLT registry; MSG91 delivers through an approved header/template. Say that plainly so “DLT” is not missing and not listed as a company we hired. |
| Resend | Transactional email |
| Cloudflare | R2 file storage **and** Turnstile bot check on public enrollment |
| MongoDB Atlas | Primary database |
| Vercel | Web hosting |
| Render | API hosting |

Do **not** list Supabase (storage moved to R2; project decommissioned). Do **not** list Sentry as live unless it is actually wired (comment-only today).

**Terms** ([TermsOfServicePage.tsx](apps/web/src/pages/legal/TermsOfServicePage.tsx)): eligibility includes `institute-admin`; paid subscription, lockout after grace/cycle-end, request-to-resume / request-to-export, Keep-subscription during honor period, no self-serve pay after lockout. Calendar still required where the product requires it. Drop 90-day self-serve resume.

**Cancellation + Refund** ([CancellationPolicyPage.tsx](apps/web/src/pages/legal/CancellationPolicyPage.tsx), [RefundPolicyPage.tsx](apps/web/src/pages/legal/RefundPolicyPage.tsx)): honor until cycle end; adding a payment method continues the next cycle without a mid-cycle plan charge; after lockout restore is admin-gated; 7-day desk / 1-month hold; keep Razorpay GST invoice language in refunds if still true.

Spot-check landing FAQ if it still says “data stays exportable at any time” without the lockout caveat.

---

## Tests, docs, evidence log

- Desk open/closed billing 403; request endpoints; 48h export grant; resume token in month 1 after desk close; purge at 30 days; JSON export gone.
- Honor-period: plan + date shown without sub id; Keep subscription does **not** charge before `nextBillingDate`.
- DNS bypass unlocks frozen; rejected once `active`.
- Digest job gone / emailMode ignored.
- `tsc` API + web `build:check`.

**Last todo, after code is in:** read every payment-related and dependent file (checkout, webhooks, lifecycle, grace job, billing routes, invoices, legal pages, templates) against `MONETIZATION_PLAN.md`. Append **all** deltas (retention 90→30, desk 7 days, request/approve resume, honor-period delayed start_at, digest removed, MD2 billing-access narrowed, legal processor list, etc.) to the evidence section of `MONETIZATION_STATUS.md` so the plan and the log match what shipped.

**Before 5173 visual check:** commit/push API to Render first.
