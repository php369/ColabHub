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
| M0 | Schema + role foundation | DONE | 2026-08-10 | (pending commit) |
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
