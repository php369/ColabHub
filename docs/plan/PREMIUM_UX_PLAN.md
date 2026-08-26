# Premium Visual Refresh Plan

**Created:** 2026-08-10 · **Owner:** Poojan Patel · **Executor:** Claude Code (phase-by-phase)

The Design Refresh track (`DESIGN_REFRESH_PLAN.md`, `D0`–`D9.5`, DONE) already restyled the whole
app once onto the Signal design system. This is a **second, more ambitious pass**: not a token
swap, a genuine room-by-room redesign of every page's layout, hierarchy, states, and motion — new
typography, a reworked landing/login/footer shell, and deeper-than-restyle polish across every
role's pages — done responsively (375/768/1280) with dark mode intact throughout.

This is a **fifth track**, independent of `MASTER_PLAN.md` (P\*), `DESIGN_REFRESH_PLAN.md` (D\*, the
track this one supersedes in part — see VD1), and `GENERALIZATION_PLAN.md` (W\*/G\*). It uses
`V`-prefixed phases and `VD`-numbered locked decisions — none of `V`/`VD` are used by any other
track. It runs alongside its sibling `MONETIZATION_PLAN.md` (`M`\*/`MD`\*); the two are independent
except where explicitly cross-referenced (this track's V0 is a prerequisite for the sibling plan's
M6).

**Guiding standard**: in an era where AI makes it trivial to stand up a working website, what
justifies a premium price and earns the client's trust is the accumulation of small, deliberate
touches — the interaction details, the states nobody forces you to design but you design anyway,
the impression the product leaves in the first ten seconds. Every phase here is judged against that
bar, not "does it look different."

All work must continue to honor `CLAUDE.md`'s standing rules and, where superseded by a `VD`
decision below, the parts of `docs/design/SIGNAL_DESIGN_SYSTEM.md` that remain in force.

---

## How to execute this plan (protocol)

Same protocol as `DESIGN_REFRESH_PLAN.md` (this track inherits its UI-verification-heavy shape),
applied to this track's own status file:

1. The user triggers work with **"execute premium refresh phase N"** (or similar, unambiguous
   reference to a V phase below).
2. Read this file's locked decisions and the target phase's scope; **read
   [`docs/design/FRONTEND_DESIGN_GUIDE.md`](../design/FRONTEND_DESIGN_GUIDE.md) in full first**
   (added 2026-08-11 after V2's approved rework — canonical for identity, typography, layout,
   motion, scroll, theming, and the verification bar, with the public pages as reference
   implementation); `docs/design/SIGNAL_DESIGN_SYSTEM.md` remains the source for token *values*
   it doesn't supersede.
3. Check [PREMIUM_UX_STATUS.md](PREMIUM_UX_STATUS.md) — confirm the prior phase is `DONE`,
   spot-check its evidence bullets. Do not re-audit the whole codebase.
4. Execute the phase. Invoke the `frontend-design`, `emil-design-eng`, and `web-typography` skills
   as design guidance during execution — every phase, not just V0.
5. Verify: `pnpm --filter web build:check` (real tsc + vite) must stay green. For every route
   touched, run the dev server on **port 5173 only** and **actually look at it** — code-reading or
   tsc-only verification is not sufficient for this track. If any `apps/api` file changed as part of
   the phase, prompt the user to commit it to Render *before* visual verification, per `CLAUDE.md`.
6. Verify responsively at 375/768/1280px **and** in both themes — this is a per-phase acceptance
   criterion (VD5), not a trailing phase.
7. Append an evidence entry to `PREMIUM_UX_STATUS.md`, mark the phase `DONE`, before starting the
   next phase or ending the session.

---

## Research corrections / grounding (recorded so a cold session doesn't re-derive them)

- **The typography choice was researched, not assumed.** "Google Sans" (the classic UI font) has
  historically been proprietary and unavailable on Google Fonts — but the user's own download at
  `apps/web/dist/assets/Google Sans/` includes `OFL.txt`: a genuine, current SIL Open Font License
  release (variable font with GRAD/opsz/wght axes, plus static weights). Use these files directly —
  convert the needed static weights to woff2, move into `apps/web/public/fonts/`, wire up exactly
  like the existing self-hosted Manrope/Geist pattern (`@font-face` + preload in
  `index.html`/`index.css`). `dist/` is a build-output folder; the woff2 outputs need to live
  somewhere committed (`public/fonts/`).
- **Never reintroduce a Google Fonts CDN `<link>`.** The app deliberately dropped that — a
  documented perf fix, since the two-hop CSS→gstatic chain was blowing the pre-paint budget and
  getting stuck on the fallback font under `font-display: optional`. Self-host only.
- **Legacy `srm`/`terracotta` Tailwind tokens are dead weight, not a restyle risk**: only the
  *definitions* remain in `tailwind.config.js` — zero class usages anywhere in `apps/web/src`
  (confirmed via grep; the D-track's R18/R19 migration already removed all real usages). V0 just
  deletes the dead definitions.
- **No reusable `Footer.tsx` exists today** — landing and login each inline their own footer, which
  is *why* the copyright name already drifted (`© Poojan Patel` on landing vs. `© ColabHub` on
  login). VD6 fixes the root cause, not just the symptom.
- **A real bug, found during research, not part of the original ask**: Privacy Policy and Terms of
  Service currently load scrolled to their third section instead of the top (likely a missing
  scroll-to-top on mount in `LegalPageLayout`/`PrivacyPolicyPage`/`TermsOfServicePage`, or a stale
  scroll-restoration/anchor carried over from navigation). Root-cause and fix this as part of V2, not
  just a visual pass over the same broken behavior.
- **This track is exhaustive against the `App.tsx` route table**, including the easy-to-forget
  routes: `AuthCallbackPage`, `CalendarCallbackPage`, `VerifyDocumentPage`, `NotFoundRedirect`, and
  every per-role dashboard-home component (`StudentDashboard`, `FacultyDashboard`,
  `CoordinatorDashboard`, `AdminDashboard`+`InstituteFleetSection`, `ViewOnlyDashboard`).

---

## Locked decisions (do not re-ask)

| # | Decision |
|---|----------|
| VD1 | **Typography**: body = pure system-font stack (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`, zero web-font bytes); headings = **Google Sans**, self-hosted woff2 (the user's own OFL-licensed download), same preload/`font-display: swap` pattern as today's Manrope/Geist; wordmark = ~~**Geist**~~ **Space Grotesk 700** (self-hosted latin woff2; owner decision 2026-08-11 during V2 — Geist read as too plain for a brand lockup; Geist assets deleted, Tailwind key renamed `font-geist`→`font-brand`), unified across every surface where "ColabHub" appears (landing, login, sidebar, onboarding/DNS screens) — fixes today's drift where the sidebar uses `font-heading`/Manrope and everywhere else uses `font-geist`. **Supersedes** `SIGNAL_DESIGN_SYSTEM.md`'s Manrope+JetBrains Mono lock — mark that entry `~~superseded by VD1, 2026-08-10~~` there, don't delete the history. |
| VD2 | **This is deeper than a restyle.** Business logic, data, routes, and API contracts stay unchanged — non-negotiable. But layout, information hierarchy, empty/loading/error states, micro-interactions, and motion are all in scope for genuine redesign on every page, not just color/font swaps. This folds in CLAUDE.md's standing "handle edge cases and errors gracefully" instruction as a literal per-page acceptance criterion — every page's empty/loading/error states get actually designed, not left as whatever placeholder exists today. |
| VD3 | Dead `srm`/`terracotta` Tailwind token *definitions* in `tailwind.config.js` (zero class usages remain) are deleted in V0. |
| VD4 | **Landing nav**: brand left-aligned (logo height + wordmark size visually matched), right-aligned links Features / Pricing / FAQs / Login. **Pricing section** (Standard + Institution "Popular"), then a **FAQ section directly below it, 5–6 Q&As**. **Footer**: expanded, modern-SaaS multi-column layout — a punchline + "Enrol Now" (scrolls to pricing) / "Login" (routes to `/login`, or `/dashboard` if authenticated) button row, then link columns (**Product**: Features, Pricing, FAQs · **Support**: Contact · **Legal**: Privacy Policy, Terms of Service), then a bottom bar: `© {year} ColabHub. All rights reserved.` + a LinkedIn icon button → `https://www.linkedin.com/in/php369/` (new tab). Login page's footer gets the same copyright/contact update, no LinkedIn (matches its existing deliberate omission of repeated Privacy/Terms links). |
| VD5 | **Responsive + dark-mode verification is a per-phase acceptance criterion** (375/768/1280px, both themes), not a trailing phase — same evidence bar as `DESIGN_REFRESH_STATUS.md`'s D8/D9 entries. |
| VD6 | **Extract a real shared `Footer.tsx`** — none exists today. |
| VD7 | **Settings merges into Profile** — one page, not two — an intentional information-architecture change (like the landing/login structural work), not a token-only change. Institute-admin's Billing page (`MONETIZATION_PLAN.md` M3/M4) is reachable from the same sidebar profile popover alongside the merged Profile/Settings. |
| VD8 | **Every cross-page navigation transition gets audited and polished**: landing↔login, landing↔legal pages, landing→dashboard (already-authenticated visitors), landing↔institute-onboarding (both tiers), dashboard→landing (sidebar "ColabHub" wordmark becomes a clickable link to `/`), logout→landing redirect, and back-button/bfcache safety after logout (no flash of cached authenticated content). Motion follows `emil-design-eng`'s restraint — tasteful, respects `prefers-reduced-motion` — not decoration for its own sake. |
| VD9 | **Contact interaction**: replace the current Sonner toast (email-copied confirmation) with an inline popover anchored to the button, not a corner toast. |

---

## Phases

Tokens first, then shared chrome, then public surfaces, then role by role — restyling a page before
the token layer is settled means restyling it twice.

### Phase V0 — Typography + token finalization

**Tasks:** implement VD1 (Google Sans self-hosted for headings, system stack for body, Geist unified
for the wordmark everywhere) — in `tailwind.config.js`: `heading` → Google Sans stack, `sans` →
pure system stack, `geist` unchanged; update `index.css` `@font-face` and `index.html` preloads
accordingly. **Remove the Manrope `@font-face`, preload, and woff2 file entirely** — after VD1
nothing references it, and shipping dead font bytes defeats the point of a system-font body. Delete
dead `srm`/`terracotta` token definitions (VD3); mark `SIGNAL_DESIGN_SYSTEM.md`'s typography
section superseded per VD1.

**Verification:** `build:check` green; visually confirm the heading font renders correctly on a hard
refresh (check for any flash-of-fallback-font regression, given the D-track's prior history of a
"landing-page font-preload" bug class in this exact area).

---

### Phase V1 — Shared chrome

**Prerequisite:** V0 `DONE`.

**Tasks:** Sidebar (unify wordmark font per VD1, make the "ColabHub" wordmark a clickable link to
`/` per VD8), `AppLayout`, extract shared `Footer.tsx` (VD6), landing nav restructure (VD4 nav half).

**Verification:** live-verified at 375/768/1280px, both themes, on every page using the shared
chrome (a sample across at least 3 different roles is sufficient — the component is shared).

---

### Phase V2 — Public surfaces

**Prerequisite:** V1 `DONE`.

**Tasks:** Landing page full redesign (hero, features, pricing-section visual layer coordinating
with `MONETIZATION_PLAN.md` M6, FAQ section, new multi-column footer per VD4), Login page (footer
consistency, contact-popover per VD9), legal pages (Privacy/Terms/`VerifyDocumentPage`) — **includes
fixing the scroll-position bug found during research** (pages load scrolled to their third section
instead of the top; root-cause and fix, not just a visual pass), `AuthCallbackPage`/
`NotFoundRedirect` states.

Ordering with `MONETIZATION_PLAN.md` M6 (pricing/FAQ data + wiring): either may run first —
whichever runs second integrates with what the first built. If V2 runs first, it lays out the
landing shell with the pricing/FAQ section anchors in place for M6 to fill.

**Verification:** live-verified at 375/768/1280px, both themes; confirm Privacy/Terms load scrolled
to the top on direct navigation and on in-app navigation from the footer.

---

### Phase V3 — Institute onboarding + DNS verification + frozen-dashboard screens

**Prerequisite:** V2 `DONE`, and `MONETIZATION_PLAN.md`'s **M2** `DONE` (this phase restyles UI that
M2 builds).

**Status:** `DONE` (retroactive — surfaces shipped with M2's 2026-08-18 live iteration; the status
table lagged). Do not reopen. Carry-overs (enroll-landing `font-extrabold` / hardcoded ink, leftover
`GlassCard` call sites) belong to **V10**, not a V3 re-pass.

**Tasks:** visual pass on the onboarding wizard (both tier modes), `DnsVerificationChallenge`, the
new frozen-dashboard modal, and the `suspended-non-payment` lockout screen.

**Verification:** live-verified at 375/768/1280px, both themes, for both tier modes and both
blocking-screen states.

---

### Phase V4 — Student pages

**Prerequisite:** V1 `DONE`.

**Tasks:** `StudentDashboard` + Application, Submission, Assessment, Meetings.

**Verification:** live-verified at 375/768/1280px, both themes, with seeded data covering at least
one empty-state case per page.

---

### Phase V5 — Faculty/Coordinator pages

**Prerequisite:** V1 `DONE`.

**Tasks:** `FacultyDashboard` + Projects, Applications, Assessment, Meetings, Panel Duties, and the
full Control Panel subtree (Analytics, Windows, Exports, Extension Approvals, Grade Release, Panels,
wizards).

**Verification:** live-verified at 375/768/1280px, both themes.

---

### Phase V6 — Admin + Institute-admin pages (beyond home)

**Prerequisite:** V1 `DONE`, H2.1 `DONE`, CP `DONE`. Homes (admin / institute-admin) and Control
Panel are already premium-passed — **out of scope**. Billing portal + invoice are owner-accepted
as perfect — **spot-check only**, no restyle. Admin Checkout (`/dashboard/admin/billing/checkout`)
was deleted as dead code — do not restore.

**Tasks:** remaining global-admin ops pages (institute-admin inherits the shared ones, scoped):

- **V6.0 primitives:** `Input` default `bg-surface`; dark-theme sidebar inactive/active contrast;
  modal submit/`toastAfterClose` timing on pages touched this phase.
- **Eligibility Upload** — full redesign (replace overbuilt GlassCard wizard with a calm ops flow).
- **Term Plan** subtree — header wrap (`actionsGrow`), GlassCard → SurfaceCard, wizard consistency.
- **Feedback** — dark search well, drop nested glass, table/sheet polish.
- **Notification Rules** — consistency pass only (layout kept).
- **Promo Codes** — full-width list (`max-w-6xl`).
- **Institute Enrolments** — full premium pass to student/CP bar.
- **Master Control** — owner-specified redesign: drop four stat cards, flatten nested cards,
  viewport-locked sticky tabs+toolbar+table header, primary Add User CTA, solid active tabs,
  quieter role chips, left-aligned tables, larger avatar initials, audit toolbar one row.

**Verification:** live-verified at 375/768/1280px, both themes, for both the global-admin and
institute-admin variants where they differ.

---

### Phase V7 — View-only pages

**Prerequisite:** V6 `DONE` (Master Control / TabNav shared with Institute Registry).

**Tasks:**

- **Home:** replicate institute-admin home **minus** the top two cards (plan + recent activity /
  signups). Primary surface = `TrackCard` at institute `scope="total"`. Analytics stay in the
  sidebar.
- Student / Faculty Performance / Mark Distribution: `max-w-6xl`, bare headers, SurfaceCard
  tables, track picker, empties/errors, skeletons, production copy.
- Institute Registry: inherit Master Control shell polish; read-only; no Audit tab.

**Verification:** live-verified at 375/768/1280px, both themes.

---

### Phase V8 — Profile + Settings merge

**Prerequisite:** V1 `DONE`. Run after V7 to keep status linear.

**Tasks (narrowed):** merge Settings into Profile per VD7 — one page, not two. Redirect
`/dashboard/settings` → `/dashboard/profile`. Full redesign: bare `PageHeader`, identity hero,
sectioned form (Academic / Personal / Account / Calendar), `Button loading`, production copy.
Calendar hidden for view-only as today. Institute-admin Billing stays in the profile popover.

**Out of this phase:** Notifications inbox, Assessments/Submissions shared routes,
`CalendarCallbackPage`, user-onboarding modal (already covered earlier).

**Verification:** live-verified at 375/768/1280px, both themes; confirm no functionality lost in the
Profile/Settings merge (every setting previously reachable is still reachable, and the old settings
route redirects).

---

### Phase V9 — Navigation-transition audit and polish

**Prerequisite:** V2, V3, V4, V5, V6, V7, V8 all `DONE` (needs every surface to exist in its final
form to audit transitions between them).

This is **not a redesign phase.** Pages stay as V2–V8 left them. Scope is the *seams between*
pages: redirects, history, theme-zone handoff, scroll reset, and motion restraint (VD8 + guide
§4–§6). If a walk finds a page that looks unfinished, file it for V10 — do not restyle it here.

Read `docs/design/FRONTEND_DESIGN_GUIDE.md` in full before executing (protocol step 2). Motion
rules that apply here, not optional:

- Instant navigation — no artificial fade-before-`navigate()` except the **one** documented
  exception: landing → `/enroll` (~180ms overlay) because public theme can be dark and the funnel
  is force-light.
- `prefers-reduced-motion`: skip that overlay, skip AppLayout's 150ms fade-in, jump `scrollToId`.
- Never restore `AnimatePresence` exit/popLayout on dashboard routes (D7.0/D7.1 history in
  `AppLayout.tsx` — two mounted page instances). Incoming fade-in only.
- Programmatic scrolls go through `utils/smoothScroll.ts`. Never raw `href="#id"` or native
  `behavior:'smooth'`.
- Do **not** "fix" `SessionExpiredOverlay` into a hard redirect to login — that is P9A O3 on
  purpose (background expiry stays in place).

#### V9.0 — Inventory (code, before any walk)

Map every seam, then walk. Do not skip this; VD8's list is the contract, not the full graph.

| Seam | Current code (spot-check before changing) |
|---|---|
| Logout destination | `authStore.logout` does `window.location.href = '/login'`. **VD8 is landing (`/`).** Change the href to `/` (keep the full-document navigation — it drops the SPA history stack; do not SPA-`navigate` to `/`). Command palette / Sidebar / AppLayout all call the same `logout()`. |
| Unauthenticated deep link | `AuthGuard` → `/login` with `state.from`. Login must honor `from` after success (or Google callback), then land on dashboard home if `from` is missing/unsafe. |
| Authenticated visitor on `/` | Landing stays public (no bounce). Hero/nav "Dashboard" CTA → `/dashboard`. Wordmark on dashboard → `/` without logging out. |
| Authenticated visitor on `/login` | Must not render the login form — bounce to `/dashboard` (V1 evidence noted this was unverified live). |
| Theme zones | Three lists must stay in sync: `PublicRouteThemeGuard` `PUBLIC_THEME_PATHS`, `index.html` FOUC `isPublicThemePath`, `OnboardingFunnelThemeGuard` `isOnboardingFunnelPath`. Toggling public theme must never write the dashboard key (guide §6). Funnel (`/enroll`, `/institute-onboarding/:token`, `/billing`, `/resume/:token`) is force-light. |
| Scroll | `ScrollProvider` resets to top on route change unless a hash is present. Legal → landing `/#pricing` (and Features/FAQs) must hash-scroll after mount. Dashboard Lenis is a **separate** `AppLayout` instance — leaving `/` for `/dashboard` must not leave a public Lenis listener attached. |
| Dirty-form | `FormGuardProvider` — in-app nav away from a dirty form prompts; logout/`window.location` is a real leave. Do not weaken this. |

#### V9.1 — Correctness (VD8 + the seams V2–V8 added)

Walk and fix, in this order. Use a real logout (not cookie surgery). If an `apps/api` file changes,
commit-to-Render before visual verify per `CLAUDE.md`.

1. **landing ↔ login** — both directions, logged-out; Login wordmark → `/`; no 400ms delay.
2. **landing ↔ legal** — Privacy, Terms, **and** the post-V2 pages that share `LegalPageLayout`:
   Contact, Cancellation, Refund. Footer + PublicNav. Arrive at scroll top (V2 bug class). Cross-
   page section links (`/#features`, `/#pricing`, `/#faq`) scroll after landing mounts.
3. **landing → dashboard** — already-authenticated: Login/Dashboard CTA, no login form flash.
4. **landing ↔ institute-onboarding** — both tiers: pricing CTA → `/enroll?tier=` (no second
   picker); bare `/enroll` still shows the picker; reduced-motion skips the 180ms overlay;
   back from wizard does not lose the Turnstile/start token in a way that double-charges (M2
   invariant — do not "simplify" the start POST). Tokenized `/institute-onboarding/:token` still
   resolves (legacy admin-priced Institution path).
5. **dashboard → landing** — sidebar + mobile-header ColabHub wordmark → `/`, session intact;
   public theme restores independently of dashboard theme.
6. **logout → landing** — explicit Sign out (sidebar, mobile, command palette) full-document
   loads `/`. Confirm cookies/session/query cache are gone before paint of the next app.
7. **bfcache / back button after logout** — from landing (or login if a bookmark), press Back.
   Must **not** flash a painted authenticated dashboard. If bfcache restores the document,
   `pageshow` + `event.persisted` (or equivalent) must re-check session and send an unauthenticated
   restore to `/` without a frame of app chrome. Cross-tab: logout in tab B clears tab A
   (`srm-session:cleared-elsewhere` already redirects — confirm it still does after the `/`
   destination change).
8. **OAuth / resume seams** (correctness only, no restyle): `/auth/callback` success → dashboard
   (or `from`); failure → recoverable, not a blank. Calendar callback
   (`/dashboard/meetings/settings/calendar/callback`) returns to the right meetings route **or**
   reopens onboarding calendar step when `needsOnboarding`. `/resume/:token` and `/billing` stay
   shell-free.
9. **404 / role mismatch** — unknown URL and role-wrong dashboard URL toast + bounce (existing
   `NotFoundRedirect` / `AuthGuard`). Do not invent an Access Denied page.

#### V9.2 — Motion polish

Only after 9.1 is green. Tasteful, not decorative:

- AppLayout incoming fade (`0.15s`, `[0.16, 1, 0.3, 1]`) respects reduced-motion
  (`motion-reduce:animate-none` or a media-query skip of `initial`).
- Landing → enroll overlay already exists; confirm it does not fire on Login/legal navigations.
- Sidebar/mobile drawer open/close: no stuck overlay, no Lenis fighting the drawer.
- Hash scrolls and in-page FAQ accordion do not push extra history entries.

**Out of this phase:** page layout/copy restyles; flattening sidebar nav accents (ShellBackdrop
spheres are keyed by per-route colour — V4 reverted that flatten on purpose); Notifications /
CalendarCallback / dead Assessments+Submissions pages (V10); new transition library.

**Verification:** `pnpm --filter web build:check` green. Manually walk the numbered list above on
port **5173**, 390/768/1440 (guide supersedes the plan's 375/1280) **and** both theme zones where
the destination is themed. Reduced-motion: OS setting or `prefers-reduced-motion: reduce` emulation,
at least logout, landing→enroll, and one dashboard in-app nav. Record each walk as pass/fail in
the status evidence — a code-only audit is not V9.

---

### Phase V10 — Cross-cutting QA pass

**Prerequisite:** V9 `DONE`.

Last phase of this track. Catch what role-by-role passes left behind: leftover routes, leftover
tokens, a11y/lint, and a full responsive+theme sweep. Prefer deleting dead code to polishing it.

#### V10.0 — Leftover inventory (grep, then act)

Confirm with grep, then either fix in this phase or record "accepted, with rationale" in the
status evidence. Do not skip a hit because an earlier phase "probably" got it.

- **Fonts/tokens:** `Manrope`, `font-geist`, Geist/Manrope woff2 files, `srm`/`terracotta` Tailwind
  keys, `font-extrabold`/`font-black` on headings (Google Sans clamps at 700 — V0 flag). Known
  remaining: `InstituteEnrollLandingPage` (`font-extrabold` + hardcoded `#2E2A26`), a few
  `font-black` UI numerals (IST clock, feedback chip) — demote headings; numerals may stay if they
  are mono/data, not display.
- **Banned product chrome:** `GlassCard` call sites (`InstituteFleetSection`, `QuickActionCard`,
  barrel export). If H2 made a call site unreachable, delete the import rather than restyle.
- **Dead / orphaned dashboard routes** (V4 flag, never signed off): `pages/assessments/
  AssessmentsPage.tsx` and `pages/submissions/SubmissionsPage.tsx` are still registered in
  `App.tsx` and **CommandPalette** still navigates to `/dashboard/assessments` and
  `/dashboard/submissions`. Grep nav + deep links. If zero legitimate consumers remain, delete the
  pages and remap the palette to the live student/faculty assessment+submission routes. If a
  consumer exists, it gets a consistency pass, not a silent 200 of a legacy page.
- **Routes that never had a V-phase of their own** (consistency to the guide, not a second
  redesign unless they fail the bar): Notifications inbox (`NotificationsPage`),
  `CalendarCallbackPage` (align empty/error to `AuthCallbackPage`), `UserOnboardingModal` (spot-
  check only — already rebuilt), Contact/Cancellation/Refund (spot-check `LegalPageLayout`
  inheritance). Billing portal + invoice stay owner-accepted — **spot-check only**.

#### V10.1 — Responsive + theme sweep

Every role, `__viewport.html` at 390/768/1024/1440, light **and** dark for dashboard; public
zone independently (its own storage key). Walk:

- Public: landing, login, legal ×5, verify (not-found), enroll (picker + preselected), onboarding
  wizard both tiers if a token fixture exists.
- Student / faculty / coordinator / institute-admin / admin / view-only: home + every sidebar
  item, including Notifications, Profile, Control Panel hub, Master Control / Institute Registry.
- Blocking screens: frozen-DNS modal, billing lockout — at least one viewport each, both themes
  where the shell is themed (funnel stays light).

Hunt: horizontal overflow, title flash during skeleton, sticky header bleed, tab fade, empty
states that aren't dashed, `bg-background` wells on inputs, public/dashboard theme leaking across
a navigation.

#### V10.2 — `react-doctor`

Run the installed `react-doctor` skill (lint, a11y, bundle, architecture, regression check).
Resolve findings or accept with a one-line rationale in the status evidence. Do not expand into
a new refactor track.

#### V10.3 — Final polish

Only issues the sweep or doctor found. No new visual system. British production copy if a leftover
US spelling survived on a user-visible string this phase already touches.

**Verification:** `build:check` green; doctor findings closed or accepted; leftover greps clean
(or listed as accepted); sweep evidence names viewports, themes, and roles — not "looked fine."
This track ends when V10 is `DONE`.
