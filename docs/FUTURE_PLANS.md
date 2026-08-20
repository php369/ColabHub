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

---

## International (non-India) institute billing

**What:** let an institute with a non-India billing address subscribe and pay in a foreign currency
(USD), GST-compliant as a zero-rated export, without disturbing the existing India/INR path
(`docs/plan/MONETIZATION_PLAN.md`'s M0–M8 core, which is India-tax-shaped end to end today).

**The concrete blocker, not just missing features:** the Standard-tier Razorpay Plan id is cached in
a single `PlatformBillingConfig.standardPlanId` field (`apps/api/src/models/PlatformBillingConfig.ts:13`)
and reused for **every** institute (`resolveStandardPlanId()` in
`apps/api/src/services/paymentGateway/checkoutService.ts:75`). If a foreign institute checks out
first and that id gets cached as a USD-denominated Razorpay Plan, the next India institute would
silently be billed off the same USD plan. This must become currency-keyed before any international
checkout can ship — not optional polish. The whole pricing path is also INR-integer-paise shaped end
to end (`STANDARD_TIER_MONTHLY_PRICE_PAISE`, `computeCycleAmounts`, `PaymentRecord`'s
`subtotal - discount + tax === total` paise-integer invariant, `RAZORPAY_MIN_AMOUNT_PAISE`, the
₹15,000 eNACH-threshold discounted-plan-minting logic) — none of it currently carries a currency.

**Research findings (verified via web search 2026-08-20, not assumed from training data):**
- **GST — zero-rated export of services.** Once the addressee's billing address is outside India,
  IGST Act §2(6) treats the sale as an export: zero-rated (not exempt — input tax credit is still
  claimable), conditional on payment received in convertible foreign exchange. Two routes: pay IGST
  and claim it back, or export under a **Letter of Undertaking (LUT)** without paying IGST at all —
  LUT is the standard choice for a small SaaS provider (avoids funding tax you'd just get refunded).
  Filed free, once per financial year, via GST portal form **RFD-11**, auto-approved on submission,
  valid till 31 March — a manual compliance step the business owner (or their CA) must do; the app
  cannot generate or invent an LUT number.
- **Invoice endorsement (Rule 46, CGST Rules) is legally mandatory text**, not a nice-to-have: an
  LUT-route export invoice must carry the exact endorsement *"SUPPLY MEANT FOR EXPORT UNDER BOND OR
  LETTER OF UNDERTAKING WITHOUT PAYMENT OF INTEGRATED TAX"* (commonly abbreviated "...WITHOUT PAYMENT
  OF IGST"), the LUT number, the destination country, and **both the foreign-currency amount and its
  INR equivalent with the exchange rate applied** — the rate must be Razorpay's actual conversion
  rate at the moment of payment (captured into the `PaymentRecord` snapshot at charge time), not
  recomputed later. **If no LUT number is configured, the correct behavior is to refuse to issue an
  export invoice, not issue one missing a mandatory field.**
- **ITC refund** (RFD-01, formula-driven against actual input expenses) is the business's CA's work
  against real accounting data — not app logic to build.
- **FIRC (proof foreign currency was received) — sources conflicted, unresolved.** Razorpay's own
  marketing claims automated eFIRC generation; another source says they don't, unlike some
  competitors. Best read: eFIRC generation is likely a feature of Razorpay's *cross-border
  collections / multi-currency account* product, which may be a **different product tier** than the
  plain Payment Gateway + Subscriptions product used for card checkout. Must be confirmed directly
  with Razorpay support before this is picked up — without an FIRC, zero-rating can't be
  substantiated if GST ever asks.
- **RBI/FEMA realization timeline is mid-change.** As of 2026-08-20: 9 months (RBI reverted from a
  15-month relaxation in June 2026). **New FEMA Export-Import Regulations 2026 take effect
  October 1, 2026** — extending it to 15 months (18 for INR-invoiced exports) but introducing a
  **monthly Export Declaration Form (EDF) as a new recurring obligation specifically for service
  exporters**, which doesn't exist today. In practice this deadline is very unlikely to bind (card
  payments settle to Razorpay's INR account in days), but the EDF is a new compliance task the
  business's accountant should be aware of before October.
- **Razorpay Subscriptions does support foreign-currency recurring billing** (USD/EUR/SGD/~100
  currencies confirmed via Razorpay's own docs), settling to INR automatically at their own forex
  rate — resolves the "can Razorpay even do this" question. **However, "international payments
  active" on the account (confirmed earlier in the monetization track) may only be the one-time-
  payment toggle** — Razorpay's docs describe enabling recurring cards in a foreign currency for
  *Subscriptions* specifically as a separate dashboard request. Confirm this is actually enabled
  before building against it.
- **Cards only, confirmed.** UPI/netbanking are India-domestic rails and don't work for a foreign
  card/bank; Razorpay's international checkout is card-only (Visa/Mastercard/Amex). Apple
  Pay/Google Pay are a wrapper around the same underlying card and need separate Apple
  merchant/domain registration — skip it; cards alone are sufficient for a working international
  checkout, no Apple Pay setup needed.
- **Pricing currency decision: charge non-India institutes in USD**, not INR. Razorpay converts at
  their own rate and settles INR to the provider's account regardless of what currency the customer
  paid in — the standard model, and it shows a foreign buyer a currency they actually recognize
  instead of an INR figure with a hidden card-network markup baked in.

**Open decisions blocking implementation (need the business owner's input, not invented by whoever
picks this up):**
1. **USD price point for Standard (and Institution) tier** — a straight FX conversion of the ₹40,000
   figure, a distinct psychologically-anchored USD number, or some other approach. Not derivable
   automatically.
2. **LUT status** — filed already (have the number/ARN ready), not yet filed (gate export-invoice
   issuance behind an empty `PROVIDER_LUT_NUMBER` config until it exists), or unknown/needs checking.
3. **Confirm with Razorpay support**: (a) which product tier the account has and whether it includes
   eFIRC generation, (b) whether "recurring cards in foreign currency" is enabled for Subscriptions
   specifically, separately from the one-time International Payments toggle already confirmed active.

**Tasks, once picked up:**
- Add `currency: 'INR' | 'USD'` to `Institute` (decided once at first checkout from the addressee's
  billing/payer address country, stored — never re-derived live) and to `PaymentRecord` (immutable
  snapshot, matching MD12's existing addressee-snapshot pattern).
- Currency-key the Standard-tier plan cache (`PlatformBillingConfig.standardPlanId` → e.g.
  `standardPlanIdByCurrency: { INR?: string, USD?: string }` or two discrete fields) so an India and
  a foreign institute never share a cached Razorpay Plan id. Institution tier's per-institute
  `razorpayPlanId` is already isolated per institute but should still be currency-checked defensively.
- `computeTax` (`pricingService.ts`): when the addressee's country ≠ India, return zero tax with an
  explicit "export" flag (never silently fold this into the existing CGST/SGST/IGST branches) — the
  CGST/SGST-vs-IGST same-state logic stays completely unchanged for India addressees.
- USD pricing constants alongside the existing `STANDARD_TIER_MONTHLY_PRICE_PAISE` (once decision #1
  above is made), threaded through `checkoutService.ts`'s amount computation and Razorpay Plan
  creation.
- Invoice rendering (`invoiceService.ts`): export endorsement line (config-gated on
  `PROVIDER_LUT_NUMBER` per decision #2 — refuse to generate rather than omit a mandatory field),
  dual-currency amount display (foreign currency + INR equivalent + rate), destination country
  (already available via the onboarding/billing `country`/`district` fields).
- `PROVIDER_LUT_NUMBER` / `PROVIDER_LUT_ARN` config (mirrors the existing `PROVIDER_GSTIN` /
  `PROVIDER_ADDRESS_*` pattern in `environment.ts`).
- Onboarding/checkout UI: currency-aware price display once an institute's address resolves to a
  non-India country (via the existing `SmartAddressForm` country selection).

**Verification criteria, once implemented:**
- An India-addressed and a USD-addressed institute can check out concurrently without either one's
  Razorpay Plan id leaking into the other's cache.
- A USD `PaymentRecord`'s `subtotal - discount + tax === total` invariant holds in USD-cent integer
  math, exactly as the existing paise invariant does for INR.
- A non-India invoice renders the LUT endorsement, dual-currency amounts, and destination country —
  or refuses to generate if `PROVIDER_LUT_NUMBER` isn't configured, with a clear internal error, not
  a malformed invoice.
- Existing India/INR checkout, tax split, and invoices are provably unchanged (full M4 test suite
  still green).

**Why not urgent:** deliberately deferred (2026-08-20) — domestic (India) market comes first;
revisit once that's stable and generating real revenue.

**When to pick this up:** whenever international demand becomes real, or the business owner
explicitly decides to open international enrollment. Resolve the three open decisions above first,
then treat this as its own phase in `docs/plan/MONETIZATION_PLAN.md` (not a bolt-on to M0–M8).
