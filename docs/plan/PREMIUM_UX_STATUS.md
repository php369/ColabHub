# Premium UX Status — execution trace

Companion to [PREMIUM_UX_PLAN.md](PREMIUM_UX_PLAN.md). **This file is the source of truth for what
has been executed.** Before executing phase N, confirm its stated prerequisite(s) are `DONE` here
and spot-check 2–3 of its evidence bullets — then proceed without re-auditing the codebase.

Update protocol (at the end of each phase): set status `DONE`, fill date + commit hash, and append a
tight evidence section below — files touched, what was verified live (viewport numbers, seeded data,
dark-mode re-check as its own claim), and the closing green-build command(s) run. Keep entries
legible, not a wall of text.

| Phase | Scope | Status | Date | Commit |
|---|---|---|---|---|
| V0 | Typography + token finalization | DONE | 2026-08-10 | 411f6d4 |
| V1 | Shared chrome | DONE | 2026-08-10 | eb99194 |
| V2 | Public surfaces | DONE | 2026-08-11 | 797294c |
| V3 | Institute onboarding + DNS verification + frozen-dashboard screens | DONE | 2026-08-18 | 378bb95 |
| V4 | Student pages | DONE | 2026-08-11 | e901ab8 |
| V5 | Faculty shared routes + window activation gates | DONE | 2026-08-22 | pending commit |
| H2 | Home page revamp (Phase 2 — Track Card, role homes) | DONE | 2026-08-26 | owner commits |
| H2.1 | Home page polish (density, funnel, skeletons, timeline scroll, empties) | DONE | 2026-08-26 | pending commit |
| CP | Control Panel premium pass | DONE | 2026-08-26 | pending commit |
| V6 | Admin + institute-admin ops (Eligibility, Term Plan, Feedback, Notif, Promo, Enrolments, Master Control) | DONE | 2026-08-26 | pending commit |
| V7 | View-only home + analytics + registry | DONE | 2026-08-26 | pending commit |
| V8 | Profile + Settings merge | DONE | 2026-08-26 | pending commit |
| V9 | Navigation-transition audit and polish | DONE | 2026-08-26 | a9ac979 |
| V10 | Cross-cutting QA pass | DONE | 2026-08-27 | 14f61e1, 57aa666 |

---

## Evidence log

*(entries appended here as phases complete, one `### V<N> — <Scope> (<date>)` section each)*

### V0 — Typography + token finalization (2026-08-10)

**Font source:** the user's OFL-licensed Google Sans download, found at
`apps/web/dist/assets/Google Sans/` (not committed — `dist/` is gitignored build output; the user
confirmed it was there from an earlier session and had been wiped by a rebuild since). Converted
`GoogleSans-VariableFont_GRAD,opsz,wght.ttf` with `fonttools`: pinned `opsz`/`GRAD` axes to their
defaults (kept only `wght` 400–700 variable, matching the font's real axis range — it does not
actually support 800/900 despite Manrope's old range implying otherwise), subsetted to
Latin + Latin-Extended (`fonttools.subset`, 7525 → 634 glyphs), compiled to woff2. Result:
`apps/web/public/fonts/google-sans-variable.woff2`, 32KB — in line with Manrope's prior 25KB, not
the 1.5MB an unsubsetted multi-script export would have shipped.

**Files touched:**
- `apps/web/tailwind.config.js` — `fontFamily.sans` → pure system stack; `fontFamily.heading` →
  `"Google Sans"` + system fallback; deleted dead `srm`/`terracotta` color definitions (VD3,
  confirmed zero class usages via grep before deleting).
- `apps/web/src/index.css` — replaced the Manrope `@font-face` with Google Sans (`font-weight: 400
  700`, `font-display: swap`, same preload-backed pattern as Geist); `html` base font-family and the
  `h1–h4`/`.font-heading` rule now use the Google Sans stack instead of Manrope.
- `apps/web/index.html` — swapped the Manrope preload link for the Google Sans woff2, rewrote the
  explanatory comment.
- `apps/web/src/components/modals/onboarding/illustrations.tsx` — one inline SVG `fontFamily` still
  hardcoded `'Manrope, Inter, ...'`; updated to the Google Sans stack so deleting the Manrope file
  doesn't silently regress this illustration (not in V0's task list verbatim, but required to make
  VD1's "nothing references Manrope after this" claim actually true).
- Deleted `apps/web/public/fonts/manrope-variable.woff2` (dead weight after the swap).
- Added `apps/web/public/fonts/google-sans-OFL.txt` — the OFL 1.1 license text + the font's own
  copyright/trademark lines (extracted from the woff2's `name` table, since `dist/`'s copy is
  gitignored and vanishes on every rebuild exactly like the source TTFs did — see below).
- `docs/design/SIGNAL_DESIGN_SYSTEM.md` — marked the Fonts section superseded by VD1 per the plan's
  instruction, left for history.
- Deleted `apps/web/public/font-comparison.html` and `apps/web/serve-font-comparison.cjs` — dead
  D7.0-era diagnostic tools (not imported/referenced anywhere, not part of the route table) that
  would otherwise have kept shipping to production 404ing on the now-deleted Manrope file and
  carrying a `fonts.googleapis.com` stylesheet link, which is exactly the CDN pattern VD1 says never
  to reintroduce.

**License / trademark check (before committing to the family name):** the woff2's `name` table
copyright (ID 0) reads `"Copyright 2025 The Google Sans Project Authors
(github.com/googlefonts/googlesans)"` — no `Reserved Font Name` clause, which under OFL 1.1 §3 must
be stated explicitly in the copyright line to restrict the name on modified versions; since it isn't
present, self-hosting a modified (instanced + subsetted) build under the name "Google Sans" is
license-compliant. Separately, name ID 7 carries a trademark notice ("'Google' and 'Google Sans' are
trademarks of Google LLC") — normal for an OFL release of a Google-authored family and not a
copyright/redistribution restriction, but worth knowing is there if this ever needs re-litigating.

**Weight range note:** Google Sans's real `wght` axis is 400–700 (confirmed via `fvar`), narrower
than Manrope's old 500–800 declared range. `font-extrabold`/`font-black` (800/900) usages —
`InstituteOnboardingWizard` (×3), `UserOnboardingModal` (×2), `EligibilityUpload` (×2) — clamp
cleanly to 700 with no synthetic-bold artifact (confirmed by rendering a live 400/600/700/800/900
weight ladder in-browser: 700, 800, and 900 are visually identical). Those headings are slightly less
bold than before; not a V0 fix (V0 owns the token layer only) — flagging for V3/V6/V8, whichever
phase next touches those three files, to either accept the softer weight or restyle with tracking/
size instead of weight.

**Verification:**
- `pnpm --filter web build:check` (tsc + vite) — green.
- Dev server on port 5173; landing page (light + dark, hard navigation) and the authenticated
  dashboard both render headings in Google Sans, body in the system stack — confirmed via
  `getComputedStyle` (`h1Font` = `"Google Sans", system-ui, ...`, `bodyFont` = pure system stack)
  and `document.fonts` (`Google Sans 400 700 - loaded`, no Manrope entry).
  `performance.getEntriesByType('resource')` confirmed both font files load via the `link`
  (preload) initiator starting ~15–23ms in, well before first paint, with `transferSize` > 0
  (32,728 / 13,664 bytes — real network fetches, not cache hits) on a `ctrl+shift+r` hard reload —
  no flash-of-fallback-font observed.
- Dark mode re-checked by toggling the `.dark` class directly on `documentElement` — headings render
  correctly (white text, Google Sans) against the dark background.
- Grepped both `apps/web/public/sw.js` and `service-worker.js` for `manrope`/font filenames — neither
  service worker precaches fonts by name (`STATIC_ASSETS` only lists `/`, `/index.html`,
  `/manifest.json`, offline/favicon), so deleting the Manrope woff2 cannot break SW install.
- **375/768px responsive check: N/A by construction, not "outstanding".** V0's diff touches only
  `tailwind.config.js` fontFamily/color-token entries, `@font-face`/font-family declarations in
  `index.css`, and preload links in `index.html` — zero layout, breakpoint, or `@media` rules
  changed, so there is no breakpoint-dependent behavior for this phase to regress. (Separately noted
  for the record: `resize_window` did not actually change the viewport in this session's browser —
  window stayed pinned at 1536px across two tabs and a fresh window — so this claim rests on the diff
  containing no responsive-affecting CSS, not on a viewport screenshot. Worth a real 375/768/1280
  sweep as part of V1 once chrome/layout is actually in scope.)

No `apps/api` file changed, so `CLAUDE.md`'s commit-before-visual-verification rule didn't apply
here.

**User feedback (2026-08-10), flagged for V2, not fixed here:** on visual review, the landing page's
system-font body text (VD1 — zero web-font bytes) reads as needing improvement, size/hierarchy in
particular. Not treated as a V0 defect — V0 owns the token/font-wiring layer only, not per-page
type scale or layout, and the landing page's actual redesign (hero, features, pricing, footer) is
V2's job. Revisit the landing page's body-text sizing/hierarchy as part of that pass.

### V1 — Shared chrome (2026-08-10)

**Files touched:**
- `apps/web/src/components/layout/Footer.tsx` (new) — VD6's real shared footer, extracted from two
  divergent inline copies. `variant="minimal"` (copyright + Contact only, used by `LoginPage`'s
  mobile sheet and desktop card) and `variant="links"` (Privacy/Terms/Contact/copyright, used by
  `LandingPage`). Both variants now render `© {year} ColabHub`, fixing the drift research flagged
  (landing previously said "Poojan Patel"). V2 replaces the `links` variant with VD4's full
  multi-column footer once the pricing/FAQ sections it references exist.
- `apps/web/src/pages/auth/LoginPage.tsx` — both inline footer `<div>`s replaced with
  `<Footer variant="minimal" className="..." />` (same className, same DOM shape, so no layout
  change); dropped the now-unused `copySupportEmail` import.
- `apps/web/src/pages/public/LandingPage.tsx` — nav restructured per VD4: brand left-aligned (was
  effectively right-aligned via an empty spacer + `justify-between`), links right-aligned
  (`Features` → `#features`, and a `Login`/`Dashboard` link reusing the existing
  `isAuthenticated`-aware `handleNavigate` soft-transition already used by the hero CTA). **Deviation
  from VD4's literal nav list, recorded per the advisor's flag**: `Pricing` and `FAQs` are not yet in
  the nav — their sections don't exist until V2, and shipping anchors to nothing fails the plan's own
  "no dead affordances" standard. They join the nav in V2 alongside the sections themselves. Footer
  swapped to `<Footer variant="links" />`; logo `alt` emptied (decorative next to visible text).
  Dropped the now-unused `Link` import (both Privacy/Terms links moved into `Footer.tsx`).
- `apps/web/src/components/layout/Sidebar.tsx` — desktop wordmark `font-heading` → `font-geist`
  (VD1: fixes the sidebar-vs-everywhere-else font drift the plan's grounding section called out);
  wrapped logo+wordmark in a `<Link to={ROUTES.HOME}>` (VD8: dashboard→landing), logo `alt` emptied
  to avoid a doubled accessible name ("ColabHub ColabHub") on the link, focus-visible ring added.
- `apps/web/src/components/layout/AppLayout.tsx` — same treatment for the mobile header's wordmark
  (`font-heading` → `font-geist`, wrapped in `<Link to={ROUTES.HOME}>`, `alt=""`, focus ring). **Also
  fixed a logo/wordmark size mismatch the user caught live during verification**: the mobile header
  had `w-8 h-8` logo next to `text-sm` (14px) wordmark text — a ~0.44 height ratio that read as the
  text being a fraction of the logo's height, unlike the landing nav's confirmed-good `h-8 w-8` logo
  + `text-2xl` (0.75 ratio) or the desktop sidebar's `w-6 h-6` + `text-xl` (0.83 ratio). Changed to
  `w-7 h-7` logo + `text-xl` wordmark (0.71 ratio) — logo slightly down, text slightly up, matching
  the approved landing-page proportions. This was a pre-existing mismatch (not introduced by this
  phase's other edits, which only touched font-family and link-wrapping) but caught and fixed in the
  same pass since it directly affects the chrome this phase owns.
- Confirmed root-cause scope of VD6 before writing `Footer.tsx`: grepped `getFullYear\(\)|©` across
  `apps/web/src` — only the landing and login copyright lines exist anywhere in the app, so the
  two-variant `Footer` fully closes the drift (no other inline copyright to migrate or exclude).
- Confirmed `ROUTES.HOME` (`/`) always renders `LandingPage` regardless of auth state (top-level
  `<Route path={ROUTES.HOME} element={<LandingPage />} />` in `App.tsx`, no guard) before wiring the
  VD8 wordmark links — an authenticated visit does not bounce back to `/dashboard`, so the new links
  are a real, working affordance, not a no-op.

**Verification:**
- `pnpm --filter web build:check` (tsc + vite) — green, three times (initial diff, mobile header size
  fix, role-branch revert below).
- **Role coverage, corrected**: the browser session was authenticated as `admin` throughout, so the
  live dashboard screenshots below are all the `user?.role === 'admin'` branch (single-line wordmark,
  no Institution block in the desktop sidebar). Rather than claim "3 roles" without evidence, the
  non-admin two-line branch (`AppLayout`'s wordmark + institution-name stack) was verified separately:
  temporarily forced the ternary to its `false` arm, confirmed via zoomed screenshot at 375px that
  "ColabHub" (text-xl) + "SRM UNIVERSITY AP" (text-[10px] uppercase) stack cleanly with no clipping
  against the `h-16` header and no visual collision with the bell/hamburger, then reverted and
  re-confirmed the admin single-line branch was restored, then re-ran `build:check` green. Note for
  whoever next touches this: wrapping the institution name inside the `Link` means the link's
  accessible name is now "ColabHub {institution}" for non-admin users, not just "ColabHub" — judged
  acceptable (still describes the destination) but worth knowing.
- Live-verified on the dev server (port 5173), across the admin dashboard chrome (Sidebar +
  AppLayout) and both public pages' chrome:
  - **Desktop (~1456px), light mode**: landing nav (brand left / Features / Login or Dashboard when
    authenticated right), `#features` anchor scroll, footer (`© 2026 ColabHub`); dashboard sidebar
    wordmark in Geist, clickable → landing.
  - **Desktop, dark mode**: toggled via the in-app theme toggle (real UI interaction, confirmation
    dialog and page reload included, not a DOM class hack) — sidebar wordmark and dashboard chrome
    render correctly in dark.
  - **375px (real browser resize by the user, not `resize_window` — see below)**: landing nav (brand
    only, links intentionally hidden below `md` since there's no mobile menu yet — Login is still
    reachable via the hero CTA), footer wraps to two lines cleanly; dashboard mobile header (hamburger
    drawer opened via its `open-mobile-sidebar` custom event — the click-dispatch tool was hanging in
    this session, confirmed unrelated to the app by using `find` + direct JS dispatch instead of a
    synthetic click) renders the unchanged nav list/profile menu correctly; logo/wordmark ratio fix
    confirmed by zoomed screenshot.
  - **768px (same real-resize method)**: landing nav shows the `md:flex` link row (Features/Login);
    footer one-line; dashboard still renders the mobile/hamburger chrome (intentional — the existing
    `lg` (1024px) breakpoint, unrelated to this phase's diff) with the corrected logo/wordmark ratio;
    dark mode re-checked at this width via a direct `documentElement.classList` toggle (same method
    V0 used) since the theme-toggle's confirm-and-reload flow was slower to repeat per breakpoint.
  - Confirmed `/login` and `/privacy`/`/terms` are force-light (`PublicRouteThemeGuard`'s
    `FORCED_LIGHT_PATHS`), so "both themes" does not apply to the login footer or landing's
    forced-light state — only the authenticated dashboard chrome (Sidebar/AppLayout) was dark-mode
    checked, correctly.
  - **`/login` was not actually rendered live** — the session was authenticated the whole time, so
    every visit to `/login` redirect-bounced straight to `/dashboard` before paint (confirmed by URL
    changing on screenshot). Forcing a real logout was skipped (no reliable click path this session —
    see below — and cookie/session manipulation to force it artificially is out of scope for this
    tool). This is N/A-by-construction the same way V0 called its responsive check N/A, not silently
    swept in: the `LoginPage.tsx` edit is a markup-identical swap (same `<div>` wrapper, same
    `className`, same children, just sourced from `Footer.tsx` instead of inlined) with zero new
    classes or structural change, so the risk surface is low, but it has not been seen rendered in
    this browser. Flagging for whoever next touches `/login` (V2 owns its full pass) to confirm on
    first contact.
- **`resize_window` tool is still non-functional in this session** (same limitation V0's evidence
  flagged) — screenshots stayed pinned at the window's real size regardless of the requested
  dimensions. Worked around by asking the user to resize the actual Chrome window by hand for the
  375/768 checks above; this is user-verified, not tool-verified. Flagging again for V2 onward in
  case the tool starts working, but the manual-resize fallback is proven to work.
- **Known pre-existing bug found during verification, explicitly deferred to V6 per user decision**:
  `AdminDashboard`'s `InstituteFleetSection` cards overflow horizontally at 375px — confirmed via a
  DOM scan (`getBoundingClientRect`) showing card containers at ~562px wide inside a 375px viewport
  (e.g. the "IIT Bombay" and "Vellore Institute of Technology..." cards), causing a horizontal
  scrollbar/bottom overflow on the admin home page. Not introduced by this phase (V1 never touches
  `AdminDashboard`/`InstituteFleetSection`); the plan assigns that component's responsive redesign to
  **V6** ("AdminDashboard + InstituteFleetSection"). User explicitly chose to leave it for V6 rather
  than a quick patch now.

**User feedback (2026-08-10), flagged for V2, not fixed here:** the landing nav's `Features` link
(and the `Login`/`Dashboard` link's own `#`-free case aside) uses a plain `href="#features"` anchor,
which (a) pushes `#features` onto the URL as a real route/history entry instead of just scrolling in
place, and (b) jumps instantly rather than scrolling smoothly — native anchor-jump behavior, no
`scroll-behavior: smooth` or JS-driven easing applied. User explicitly OK'd deferring this. Fix
belongs in V2 alongside the `Pricing`/`FAQs` anchors joining the same nav (V2 already owns building
those sections) — replace all three with a single `scrollIntoView({behavior: 'smooth', block: '...'})`
(or the existing Lenis instance used elsewhere in the app, e.g. `AppLayout.tsx`, if a landing-page
instance makes sense) driven by `onClick` + `preventDefault`, not raw `href="#..."`, so the URL never
changes and the motion matches the rest of the app's easing.

No `apps/api` file changed, so `CLAUDE.md`'s commit-before-visual-verification rule didn't apply
here.

### V2 — Public surfaces (2026-08-11)

Executed in two passes: an initial pass the user **rejected** ("almost the same as it was, just
added the required features"; recurring Lenis+raster scroll jank), then a ground-up rework the
user **approved with 11 tweaks**, all applied. The rework and its rules are codified in
`docs/design/FRONTEND_DESIGN_GUIDE.md` (new, canonical — wired into this plan's protocol step 2,
MONETIZATION_PLAN's protocol step 8, and CLAUDE.md); read that for the full design rationale.

**What shipped (all public surfaces rebuilt, not restyled):**
- `LandingPage.tsx` — full-width rail (`max-w-[1400px]`), non-sticky nav (brand lockup rebalanced
  h-6 logo / text-2xl wordmark; links text-[15px]; theme toggle; **fixed-label "Login"** text link
  (darker ink accent, auth-aware destination — deliberate label policy, hero CTAs stay
  auth-aware); balanced 2-line hero (`[text-wrap:balance]`, comma kept inside the accent span to
  kill an orphaned-", on" break the first screenshot caught) with one gradient accent phrase;
  **pure-DOM macOS-Chrome product frame** (traffic lights, tab, address bar) rendering a realistic
  faculty dashboard mirrored from the real `FacultyDashboard.tsx` (Pending Applications / MoM
  Awaiting Review / Upcoming Meetings / Panel Duties, window-notice banner, MoM cards); features
  as a bento (2 wide cards with pipeline/meetings motifs + 4 compact) with cursor-spotlight
  hover; new "How it works" 3-step section; pricing/FAQ/role-strip retained (MD5/VD4 content
  locked) on the new rails; mobile nav menu (previously links just vanished <768px).
- **Scroll:** V1-pass removed Lenis + both hero rasters (7063.webp, background.webp deleted) and
  the 400ms fade-before-navigate; rework **reinstated Lenis on public routes** (user decision —
  safe now the paint weight is gone) via `ScrollProvider` + a `registerLenis` bridge in
  `utils/smoothScroll.ts`, whose `scrollToId` rides Lenis, falls back to a cancellable rAF tween,
  and jumps instantly under reduced-motion/hidden-tab. Root-caused two scroll bugs: legal pages
  opening mid-scroll (React Router never resets scroll — fixed in ScrollProvider) and native
  `behavior:'smooth'` **silently no-oping** (Chrome suspends rAF + smooth scrolling in hidden
  tabs / under OS animation-off settings — hence never native smooth, always the helper).
- **Brand:** wordmark font Geist → **Space Grotesk 700** (self-hosted latin woff2 12.8KB, OFL;
  preload swapped, Geist assets deleted, `font-geist`→`font-brand` across 11 files incl.
  Sidebar/AppLayout/onboarding). VD1's wordmark clause annotated as superseded in the plan.
- **Dark theme on public pages:** landing/legal/verify removed from `FORCED_LIGHT_PATHS` (guard +
  index.html FOUC script, kept in sync); toggle in landing nav via existing ThemeContext; all
  backdrops repainted as token-driven `color-mix(var(--primary|--border))` gradients so both
  themes render from one markup. `/login` + `/auth/callback` stay force-light (photo/Google
  button).
- **Legal pages:** `LegalPageLayout` rebuilt as a crisp document (ink H1, hairline sections,
  sticky TOC + scrollspy, rAF progress bar, no framer/glass/gradient-text); intro block de-carded
  to a primary-rule lead paragraph (was clashing glass card); last amber `text-chart-3` accents →
  `text-primary`; `LegalPageSkeleton` rebuilt to mirror the new layout (old one mimicked the
  deleted glass design). `VerifyDocumentPage`/`LoginLayout`/`AuthCallbackPage` aligned to the
  same backdrop/card language (blurred spheres removed).
- VD9 popovers (`ContactPopoverButton`, `TierCta`) and VD4 footer structure carried through;
  footer on the wide rail; `utils/pricing.ts` remains M6's single source for MD5 numbers.

**Verification:** `build:check` green (zero warnings) after each pass; every route eyeballed live
on 5173 — landing light+dark (toggle exercised via real UI control, preference persists across
routes, restored to light after), Privacy dark+light incl. TOC jump landing at exact
`scroll-mt` offset (sec-8 → 80px) and scrollspy tracking, `/verify/:id` not-found state,
`/auth/callback` no-code error state, `/login` (logged out via real UI in the first pass);
375/768 via the same-origin iframe harness (media queries resolve against iframe viewports;
`scrollWidth−innerWidth ≤ 0` at both widths, mobile menu opened, harness deleted before commit);
anchor scrolls verified by end-position with the hidden-tab rAF gotcha documented in the guide.
No `apps/api` change, so the commit-to-Render rule didn't apply. Known scope note: dashboard
in-app surfaces still carry Signal-era styling — V4–V8 roll the guide outward, and AppLayout's
own Lenis instance was deliberately untouched.

### V2 — Addendum: user-directed rework of public surfaces (2026-08-11, commit 193b704)

Two follow-up rounds after the initial V2 evidence above, both driven by direct owner feedback on
the live pages (not a fresh audit). `docs/design/FRONTEND_DESIGN_GUIDE.md` was updated in place to
match — see its "Corrected 2026-08-11, twice, same day" note for the full auth-visual back-story.

**Round 1 — layout/brand/theme fixes:**
- `LandingPage.tsx`: nav un-stickied (in-flow, scrolls away); nav rail widened to `max-w-[1400px]`
  full-bleed (brand hard-left, links hard-right, larger link text); brand lockup rebalanced (logo
  down, wordmark up); hero subhead widened (`max-w-2xl`→`max-w-3xl`) to stop a lone 3rd-line word;
  `ProductFrame` rebuilt as a realistic macOS-Chrome-window faculty dashboard mock with taller
  `min-h` (was reading short/wide, not laptop-proportioned); features grid → bento with a
  cursor-spotlight hover and a new "How it works" section.
- **Public-zone theme isolation** (`ThemeContext.tsx`, `PublicRouteThemeGuard.tsx`, `index.html`):
  landing/login/auth-callback/legal/verify now default to **dark** and persist to their own
  `colabhub_public_theme` key, fully isolated from the dashboard's `srm_portal_theme` — confirmed
  live both directions (dashboard forced light → landing still dark; landing toggled light →
  dashboard key untouched). Root-caused and fixed a same-commit mount-effect race that had been
  silently writing the public zone's resolved class into the dashboard's own storage key (see the
  guide's §6 gotcha write-up) — caught by testing on a real dark-system-preference machine where
  the symptom was masked by coincidence until an explicit isolation test forced app-mode and
  public-mode to opposite values.
- `SRMPageLoader.tsx`: dropped "Initializing Portal"/"Securing connection..." copy, rebuilt as one
  token-based ring + mark (was hardcoded slate colors, ignoring theme).
- **Shared `PublicNav.tsx`** extracted (brand, section links, theme toggle, Login) and now used by
  both `LandingPage` and `LegalPageLayout` — legal pages' old back/print/share bar is gone;
  cross-page section links (`navigate('/#id')` + a hash-scroll mount effect in `LandingPage`)
  verified working end to end from `/privacy`.
- `LegalPageLayout.tsx`: eyebrow-above-title + right-aligned "Updated" meta line replaces the two
  competing pill badges; real `Footer variant="links"` appended (was footerless); glass/gradient
  intro card replaced with a primary-rule lead paragraph; last `chart-3` (amber) accents → `primary`.
- `Sidebar.tsx` wordmark `text-xl`→`text-2xl` to match the new landing/login lockup ratio.

**Round 2 — login page correction:**
- Desktop split-panel column was mixed-alignment (left-aligned brand/heading, centered form) — now
  one centered column throughout; removed the "Back to Home" chip (the wordmark itself is now the
  home link, `Link to="/"`, on both mobile and desktop, `alt=""` on the adjacent logo to avoid a
  doubled accessible name).
- **`AuthShowcase` (a from-scratch SVG "orbit" illustration) was rejected outright** ("the worst
  illustration") and replaced by restoring the original `AuthVisual.tsx` photograph
  (`git checkout HEAD --` on both the component and `auth-visual.webp`, which V2's first round had
  deleted) — corrects the guide's earlier claim that photos are banned on this surface; that ban is
  scoped to scroll-jank-prone pages, not a static split-panel.
- Mobile now uses a **separate crop**, `auth-visual - mobile.webp` (owner-supplied asset), positioned
  `object-top` so its focal point sits in the strip actually visible above the bottom sheet
  (`max-h-[88vh]`) instead of mostly hidden underneath it.
- Both images preloaded via a `useEffect`-injected `<link rel="preload">` in `LoginPage.tsx`
  (route-specific, not in shared `index.html`), sourced from one `encodeURI()`'d constant per asset
  so the space in the mobile filename can't drift out of sync between the `<img src>` and the
  preload `href`.

**Verification:** `build:check` green after every change in both rounds (zero new warnings). Live
on 5173: landing/login/legal in both themes (toggle exercised via real UI, isolation tested by
forcing opposite values on each key); 375/768 via the disposable iframe harness (deleted before
each commit) — zero horizontal overflow, mobile sheet renders opaque with the photo correctly
positioned above it (a mid-entrance-animation screenshot briefly looked broken/transparent — not a
real bug, confirmed by re-screenshotting after the sheet's `motion.div` settled). No `apps/api`
file touched in either round, so the commit-to-Render rule didn't apply.

### V2 — Addendum 2: landing copy revamp (PAS), pricing repack, footer + popover rework (2026-08-11, commit 1083dec)

Owner-directed content pass over the same V2 surfaces — no new phase, no visual-system change.
Driven by the brief "the landing page reads student-facing and text-heavy; the buyer is a dean,
HOD, coordinator, or administrator." Executed with the installed `copywriting`, `copy-editing`, and
`pricing` skills. An initial pass was **rejected** as too conservative (a tightening, not a
revamp); this entry is the accepted rework. Guide updated in place — see its §1 brand-marks bullet,
§2 `balance` vs `pretty` correction, §7 CTA/pricing/landing-narrative rules, and §8 items 3–4.

**Copy (PAS: problem → solution → capability → price → objection):**
- New **problem section** between hero and features (`PROBLEMS`) — fragmentation, no visibility,
  manual follow-up, matching the three pains the owner named. Deliberately flatter treatment than
  the capability bento (plain bordered cards, no spotlight) so the beat reads as a different kind
  of section. Features section re-eyebrowed `Capabilities` → `The solution`.
- Hero moved from stating scope ("From proposal to grade release") to stating value — **"Complete
  oversight of every project you run"** — visibility being the decision-maker's first question.
- Capability copy recast to institutional consequence; `index.html` description/OG/Twitter meta
  realigned to the same positioning.
- **Every agitation line is a restatement of how the work runs without a system, never a
  statistic** — there is no customer data, and PAS is where invented claims creep in.

**Roles:** `PRICING_ROLE_FEATURES` and its 4-column grid **deleted** (only consumer was
`LandingPage`); replaced by a roles FAQ entry rendered as a compact `dl`, placed second (buyers ask
"who operates this?" straight after "is this for us?"). Adds **Institute Admin**, described as
*scope* ("your own administrator, scoped to your institution") not a screen tour — M0/M1 are `DONE`
so the role is real and server-enforced, but M3's dashboard is `TODO` and M4 billing is unbuilt, so
neither is claimed. Global `admin` deliberately omitted: that's the platform operator account, not
something an enrolling institution receives. `FaqItem.answer` widened to `ReactNode` (string
answers keep the original `<p>` treatment).

**Pricing (both tiers ship the identical product; seats are the only axis):** the two identical
8-bullet lists were collapsed into one `PRICING_INCLUDED` block below both cards — cards now carry
only price / seat range / who-it's-for / CTA. Badge "Recommended" → **"Institution-wide"**
(defensible; the old label was an unevidenced claim). Per-tier `ctaLabel` added: "Start a pilot" /
"Enrol your institution". **"Book a demo" was explicitly dropped by the owner mid-task** — there is
no scheduling flow (M2/M6 `TODO`) and enrolment, not a demo, is the conversion goal. All prices
interpolate `STANDARD_MONTHLY_PRICE_INR` / `STANDARD_SEAT_CAP` (owner changed the price to ₹40,000
mid-task; it flowed through with no literal to chase).

**Footer** rebuilt to the requested two sections: CTA (punchline + desc + both buttons) left with
quick links right, then the one-line bottom bar. Standalone brand/description block removed. Social
marks are now inlined **Simple Icons** paths (LinkedIn + X → `x.com/php369`) with **no circular
enclosure** — lucide 0.294 has no X mark and its outline style clashed with a solid brand glyph.

**Two bugs found and fixed (neither in scope, both real):**
1. `ContactPopoverButton` armed its auto-dismiss timer *inside* the `clipboard.writeText` resolve
   handler while rendering "Email copied" optimistically — so a rejected *or hung* clipboard write
   left the confirmation on screen permanently with no address shown. Timer is now armed on open;
   a confirmed failure cancels it and shows the address. Logic extracted to
   `hooks/ui/useCopyEmailPopover.ts` and shared with `TierCta` (1s vs 1.5s).
2. Footer section links (including the primary CTA) were **dead clicks on `/privacy` and `/terms`**
   — they called `scrollToId` for sections that only exist on `/`. Now mirror `PublicNav`'s
   cross-page pattern (`navigate('/#id')`); verified Enrol from `/terms` lands on `/#pricing`.

**Wrapping (owner-reported):** section titles were spilling exactly one word onto a second line on
a laptop. `SectionHeader` now uses **`[text-wrap:pretty]`, not `balance`** (balance evens to 50/50,
which is wrong here — see guide §2), with the title on a wider measure (`max-w-4xl`) than its sub
(`max-w-2xl`), plus two subs shortened to fit. Measured per width: **1024/1440 → every section
title and sub on one line**; 768 → titles 2L / subs 1L; 390 → naturally distributed.

**Viewport harness now committed:** `apps/web/public/__viewport.html` — same-origin iframes at true
widths (390/768/1024/1440), CSS-transform-scaled so all four fit one screenshot, guarded to
`localhost`/`127.0.0.1`. This ends the create-and-delete-a-throwaway cycle the earlier V2 entries
describe. `resize_window` remains a confirmed no-op (tab renders on a fixed 1536px offscreen
surface; `sm` always matches).

**Verification:** `build:check` green after every change. Live on 5173 across all four widths via
the harness; roles FAQ, pricing block, and both footers (landing + `/terms`) eyeballed; popover
timing measured on both success and failure paths with a real click (success) and a scripted click
(failure — no user activation, so `writeText` rejects). Three hidden-tab artifacts diagnosed rather
than "fixed": lingering Radix popper node (exit transition needs rAF), ~1s `setTimeout` clamping,
and script-click clipboard rejection — all now recorded in guide §8.4. **Not verified:** true mobile
hardware; the harness is a breakpoint check, not a device check. No `apps/api` file touched, so the
commit-to-Render rule didn't apply.

### V3 — Institute onboarding + DNS + frozen/lockout screens (2026-08-18)

*(Retroactively marked `DONE`. The surfaces were built and live-iterated with `MONETIZATION_PLAN.md`
M2; this status row stayed `TODO` after V4–V8 completed. Evidence is from those commits and the
current tree, not a new visual pass.)*

**Prerequisite check:** V2 `DONE` (2026-08-11); M2 `DONE` (same day batch, core commit `378bb95`).

**What shipped (V3's task list, on current code):**
- **Onboarding wizard, both tiers** — `InstituteOnboardingWizard.tsx` + `/enroll` entry
  (`InstituteEnrollLandingPage.tsx`). Standard drops expected-range fields and continues into M4
  checkout; Institution collects ranges and waits for admin pricing. Shared chrome: `Wordmark`,
  `font-heading`, funnel force-light (`OnboardingFunnelThemeGuard`), `InstituteOnboardingSkeleton`.
- **`DnsVerificationChallenge`** — public token path and dashboard frozen path share the challenge
  UI (`DnsVerificationChallenge.tsx`).
- **Frozen dashboard** — `InstituteFrozenDnsModal` (non-dismissable, wraps the challenge) while
  `accessState === 'frozen-pending-dns'`. Follow-up visual/behavior commits after M2: `16e6503`
  (DNS moves post-payment into the frozen dashboard), `4a0843f` (frozen-dashboard update).
- **`suspended-non-payment` / cancelled lockout** — `InstituteBillingLockout` (shell-free, institute-
  admin keeps Billing when the 7-day desk is open). Follow-up: `cdbd01b` lockout/export updates.

**Verification (inherited from M2's live iteration, not re-run this session):** M2 status evidence
covers both tier E2E paths and production-exercised checkout/OTP/Razorpay. `pnpm --filter web
build:check` was green at M2 close-out. V10 owns leftover token polish on the enroll landing
(`font-extrabold`, hardcoded `#2E2A26`) — not a V3 reopen.

### V4 — Student pages (2026-08-11)

Only V1 `DONE` was the prerequisite (per the plan, not V2/V3) — public-surface work stayed
untouched. Scope trimmed by 3 (advisor call before starting): `CalendarCallbackPage` and
`CalendarConnectCard` belong to V8/V5 respectively (the latter is never rendered by student
`MeetingsPage`, only faculty Meetings + Settings); dead/orphaned legacy pages (`pages/submissions/
SubmissionsPage.tsx`, `pages/assessments/AssessmentsPage.tsx`, and their exclusive dependents —
found during research, confirmed zero real importers via grep, unreachable from the student nav)
were left alone, not redesigned or deleted — **flagged here as a proposed follow-up for user
sign-off**, not acted on unilaterally.

**Files touched (16):**
- **Shared primitives** (normalized first, per the guide's "loading state every page shows" ordering):
  `components/ui/skeleton.tsx` (`bg-slate-200/60 dark:bg-slate-700/60` → `bg-muted`),
  `components/common/DashboardSkeletons.tsx` (`bg-white/50`/`border-slate-200/60` → `bg-surface`/
  `border-border` throughout), `pages/dashboard/DashboardPage.tsx` (greeting chip:
  `bg-surface/70 backdrop-blur-md` → solid `bg-surface`, §1's banned-glass list) — all three render
  on every role's dashboard; spot-checked live via a second `dev-login.ts --role faculty` session
  (`gautamraju_angajala@srmap.edu.in`) — faculty `/dashboard` renders the same greeting chip and
  skeleton primitives correctly (see Verification below).
- **`pages/student/hooks/useStudentTrackData.ts`** — the systemic gap: `/submissions/my` and
  `/student-evaluations/my` were `.catch(() => null)`'d inside the query, so a real fetch failure
  rendered identically to "no submissions/grades yet" on both Submission and Assessment (the same
  false-empty class `DashboardPage`'s own O2 fix already covers, never propagated here). Removed the
  catches so `Promise.all` rejects into `bundleQuery.isError`; hook now also exposes `isError`
  (`dashboardQuery.isError || bundleQuery.isError`) and a combined `refetch`.
- **`pages/dashboard/StudentDashboard.tsx`** — promoted the buried footer stat pair (Applied/
  Approved) into a top `StatTile` strip (tracks/in-a-group/applications/approved) shown once there's
  something to summarize; Recent Applications rows switched from `bg-surfaceAlt` flat fill to the
  guide's hairline-card hover language (`border-border` → `hover:border-primary/30
  hover:-translate-y-0.5`).
- **`pages/dashboard/StudentPanelCard.tsx`** — was `secondary` (a second brand hue, oklch hue 165 vs
  primary's 262) throughout and silently `.catch(() => undefined)`'d its fetch. Rewrote as an
  explicit `loading | ready | empty | error` state machine (`loading`/`empty` render nothing, matching
  prior behavior for the common case; `error` now shows a dashed retry row instead of silently hiding
  a real panel assignment); recolored `secondary` → `primary`.
- **`pages/student/AssessmentPage.tsx`** — this page's *entire* accent was `warning`/amber (card
  borders, section icons, the track-switcher pill, submission-history header wash, feedback callout),
  not just its empty-state theme — a full second-brand-accent page, the most significant §1 violation
  found this phase. Converted every decorative/structural use to `primary`; **kept** the two
  genuinely semantic uses (`text-warning` on "Awaiting grade release" and the "Under Review" badge —
  real pending-state signals, same convention as `WindowStatusRow`'s upcoming=amber). Added the
  `isError` branch (model: `DashboardPage.tsx`'s O2 fix) before the "no active enrollment" check, so a
  failed fetch can't be misread as "not enrolled". `EmptyState` theme overrides: `amber` → `indigo` for
  the two "not-yet-open"-shaped screens (now matches `SubmissionPage`'s sibling convention for the
  identical "no active track" scenario), dropped entirely (defaults to neutral `slate`) for "No
  History Found".
- **`components/assessment/GradingReferenceTrigger.tsx`** — its trigger button was also
  `warning`-accented; recolored to `primary`. Correction to an initial (wrong) note written mid-phase:
  grepped its importers before finishing this entry — it is **not** actually shared with faculty's
  `AssessmentPage.tsx` (only `pages/student/AssessmentPage.tsx` imports it), so there was no
  cross-role blast radius to spot-check here in the first place.
- **`pages/student/SubmissionPage.tsx`** — the most heavily-styled file in the student surface
  (11 `GlassCard`/`rounded-2xl` hits going in). Two concrete §1/layout fixes: the submit CTA's
  `bg-gradient-to-r from-primary to-secondary` (two hues, banned gradient-as-default) → solid
  `bg-primary hover:bg-primary/90`; the loading skeleton's `rounded-[2.5rem]` (outside the app's
  8/10/14/`2xl` radius vocabulary, an outlier next to every sibling card) → `rounded-2xl`. Added the
  same `isError`/retry branch as Assessment, wired to the same hook fix above.
- **Application area** (`pages/student/application/`): `ApplicationPhasePage.tsx` gained an
  `isError`/retry branch (`useMyEnrollments`/`usePhaseState` already threw real errors — just never
  checked); `Marketplace.tsx` — added an `isError` branch, and split the single "no projects match
  your filters" message into two: `filtered-out` (with a "Clear filters" action) when
  search/department/availability/sort are active, `empty` ("no projects posted yet") otherwise —
  previously both cases were indistinguishable. `GroupFormation.tsx`/`GroupCard.tsx` (application's
  own, not the dashboard's) — teammate/invite search previously rendered nothing on zero results;
  both now track `hasSearched` and show "No students found matching …" (reset on every keystroke so a
  stale message can't linger over a new, not-yet-searched query). `MyApplications.tsx`/
  `RequestsPanel.tsx` — the three bare-`<p>`-in-`GlassCard` empty texts converted to `EmptyState
  size="sm"`, consolidating the folder's three empty-state patterns (component / plain text /
  dashed-row) down to two (`EmptyState` at page/section level; `MeetingRequests.tsx`'s dashed-row
  style — already `EmptyState`-based — and `MeetingsPage.tsx`'s `DashedEmptyRow` are the one
  deliberate exception, kept for their inline-with-a-CTA shape). `PathChoice.tsx`,
  `ApplicationWorkspace.tsx`, `ApplicationForm.tsx`, `MeetingRequests.tsx`, `CarryForwardPicker.tsx`
  read as already current-style on inspection — no changes; `CarryForwardPicker`'s modal-internal
  "no completed past projects" text left as plain inline text (dialog-scoped, judged too minor to
  warrant the full `EmptyState` treatment).
- **`pages/student/MeetingsPage.tsx`** — kept its existing flat hairline-row pattern as-is per the
  plan's own note (it already **is** the guide's card language, evolving it further wasn't needed).
  One correctness fix: the fetch-error `EmptyState` was `variant="error" theme="cyan"` — cyan/info is
  semantically wrong for an error (the component's own `VARIANT_DEFAULTS` maps `error` → `rose`);
  dropped the override. The rest of the page's cyan/amber/emerald/red/slate usage is legitimate
  multi-state status differentiation (5+ meeting/request states need distinguishing colors, the same
  precedent as `WindowStatusRow` elsewhere), not a rogue brand accent — left untouched.
  `MeetingTypeFilter.tsx`/`MomPdfViewer.tsx` already current-style, no changes.

**Known gap, not fixed this phase (flagged, not silently skipped):** `useMyMeetingRequests`,
`useIncomingJoinRequests`, `useOutgoingJoinRequests`, `useEligibleSourceProjects` (all in
`application/hooks.ts`) follow the same "swallow to `[]`" pattern `useStudentTrackData` had —
a failed fetch renders identically to "nothing here". Not fixed here because these hooks have many
call sites across both the Application area and (some) Meetings, and changing their error contract
is a wider blast radius than this phase's effort budget covers safely without re-verifying every
consumer. `useStudentTrackData` was the one explicitly prioritized (advisor call) since it's the
single highest-traffic instance, feeding both Submission and Assessment.

**Also flagged, out of scope:** the shared `Sidebar.tsx` nav gives each route its own accent color
(Assessment's nav icon is amber even after this phase's page-content fix) — a cross-cutting,
all-roles chrome decision belonging to V9/V10, not a student-only redesign.

**Verification:**
- `pnpm --filter web build:check` green after every area (Dashboard → hook fix → Assessment →
  Submission → Meetings → Application) and again after the forced-state screenshot round below.
- Live on port 5173 throughout, using `apps/api/src/scripts/dev-login.ts --role student` against a
  real seeded student (`krishna_s@srmap.edu.in`) who happens to carry real populated data (accepted
  UROP project, 3-member group, no submissions yet, no meetings yet, no external-panel assignment) —
  giving simultaneous live coverage of both populated states (Dashboard's track/group/faculty/project
  cards, Application's "My project"/"My group" accepted view) and empty states (Submission's
  not-yet-open-per-component rail, Assessment's "not submitted yet" per component, Meetings' fully
  empty active/history state) without needing a second fixture.
- **Faculty spot-check** (advisor-required, since three shared primitives were touched): fresh
  `dev-login.ts gunatit_jariwala@srmap.edu.in` session (this specific faculty rather than
  `--role faculty`'s arbitrary first match, so the account actually supervising the student fixture's
  data could be checked too). Faculty `/dashboard` confirmed live — greeting chip (no more
  `backdrop-blur`), `DashboardPageSkeleton`/`Skeleton` render correctly. Faculty `/dashboard/assessment`
  (`Internal Grading — CLA-1`) also confirmed live — a genuinely different component from the student
  page, not a `GradingReferenceTrigger` consumer (see correction above).
- **Both themes, all five areas** (VD5, not optional): dashboard theme set explicitly via the real
  toggle each direction, then re-verified — dark: Dashboard (direct), Application/Submission/
  Assessment/Meetings (`__viewport.html`, confirmed dark background + tokens at all 4 widths); light:
  Dashboard (direct + toggle), Application (direct, accepted view + group roster), Submission/
  Assessment/Meetings (`__viewport.html`, re-run after toggling the real theme control to light).
  Every one of the five areas has now been seen in both themes, not just Dashboard.
- **375/768/1024/1440 → superseded to 390/768/1024/1440 per the guide** (canonical over the plan's
  literal 375/768/1280): all five areas checked via the committed `__viewport.html` harness in both
  themes (above) — no horizontal overflow, mobile sidebar↔hamburger switch correct, component
  rails/stat grids reflow cleanly at every width. (One session-local gotcha, not a product bug: rapid
  re-navigation of the harness briefly queued requests behind the browser's per-host connection cap,
  showing stuck skeletons for a few seconds on Assessment/Meetings — confirmed via
  `read_network_requests` that every underlying API call had actually returned 200, and a longer wait
  resolved it. Recorded here in case a future session hits the same false alarm.)
- **Forced-state screenshots** for the states this student's fixture couldn't reach naturally (VD2 is
  a per-phase acceptance criterion, so "nobody saw it" isn't good enough) — temporarily edited
  `ApplicationWorkspace.tsx`'s `accepted` to `false` (reveals the Marketplace tab past this student's
  already-accepted project) and, separately, `application/hooks.ts`'s `useMarketplace` to force-throw,
  screenshotted, then reverted both (confirmed via `git diff --stat` showing zero diff on either file
  before the final `build:check`) — same temporarily-force-and-revert method V1's evidence used for
  its role-branch check:
  - Marketplace's real project list (Gautam Raju Angajala's + Gunatit Jariwala's postings) renders.
  - `filtered-out` empty state: searched `"zzzznomatch"` → `EmptyState` (FilterX icon, "No projects
    match your filters", "Clear filters" action) rendered; clicking "Clear filters" correctly restored
    the full list — the split from the plain `empty` variant is real, not just code that compiles.
  - `isError` state: force-thrown `useMarketplace` → `EmptyState variant="error"` (rose `AlertTriangle`,
    "Couldn't load projects", Retry) rendered correctly — taken as representative of the same
    `isError`/retry pattern applied to `SubmissionPage`, `AssessmentPage`, `ApplicationPhasePage`, and
    `StudentPanelCard` (not each individually re-forced and screenshotted).

**Not verified this session, named explicitly (VD2 gap, not silently skipped):**
- Marketplace's plain `empty` variant ("no projects posted yet" — zero postings, not filtered) —
  only the `filtered-out` branch was reachable with real seeded project data.
- `GroupFormation.tsx`/`GroupCard.tsx` zero-result search feedback ("No students found matching …") —
  requires a pre-group-formation student or an admin-invite search with a genuine zero-match query;
  the fixture student is already in an approved group.
- `MyApplications.tsx`'s "No pending applications" `EmptyState` and `RequestsPanel.tsx`'s two
  ("Nothing waiting on you" / "No requests sent") — the fixture student's applications are all
  resolved (one approved, two released), so the zero-pending branch was never rendered.
- A genuinely fresh/never-enrolled student's empty Application first-paint (`PathChoice`'s solo/group
  picker) — the one seeded student available had already chosen a path.
- A second faculty-side action mid-flow (e.g. approving a join request live) to watch the student side
  update in real time.

No `apps/api` file changed, so the commit-to-Render rule didn't apply. Committed at `e901ab8` after
the owner confirmed (asked explicitly per the standing no-auto-commit rule).

### V4 re-pass — Student premium UX polish (2026-08-22)

Owner-requested second pass on all student surfaces (empty-first journey, Assessment layout overhaul,
Home mark-distribution visibility, modal backdrop blur). V4 status stays `DONE`; this is an additive
evidence entry, not a phase reopen.

**Shared primitives:**
- `EmptyState.tsx` — renders `subtitle` as guide eyebrow; `rounded-lg` (was `rounded-2xl`).
- `SurfaceCard.tsx` promoted to `components/ui/`; studentHome re-exports.
- `dialog.tsx` / `alert-dialog.tsx` — overlay `bg-black/80 backdrop-blur-sm` (Sheet already matched).
- `Button.tsx` — optional `loading` prop (inline `Loader2`).
- `toastAfterClose.ts` — toast after dialog settle (~220ms).
- `constants.ts` — student nav accents unified to primary only.
- `GlassCard.tsx` — hover aligned with SurfaceCard lift language.

**Home:**
- `TrackWorkspace.tsx` — `TrackDomCard` now renders in pre-formation branch when `dom.components`
  exist (fixes enrolled-but-no-path students never seeing mark distribution).
- `DashboardPage.tsx` — primary/muted greeting chip, `en-GB` dates, first-name title.
- `PriorityAction.tsx` / `utils.ts` — primary CTA + commitment-named labels; deduped application CTA
  when priority banner covers it.
- `StudentDashboardSkeleton` — layout-true student loading shell.
- British copy: enrolment wording; metrics label "Groups".

**Application:**
- `PathChoice.tsx` — guided first viewport (Reveal, SurfaceCard-style option cards, no GlassCard shell).
- `ApplicationPhaseSkeleton.tsx`, `ApplicationProgressStrip.tsx` — new.
- `ApplicationPhasePage.tsx` — skeleton + progress strip after path lock.
- `MyApplications.tsx` — Browse projects CTA on empty; human status labels.

**Submission:**
- `SubmissionPage.tsx` — Application CTA on `!projectId` gate; confetti removed; British copy;
  skeleton `rounded-lg`; toast duration 1.5s.

**Assessment (full overhaul):**
- `AssessmentPage.tsx` — rewritten: `!projectId` gate + calm pre-submit empty; horizontal progress
  pills; featured total SurfaceCard; expandable component dossier rows; disclosure-based history;
  layout-true skeleton; Reveal motion (no framer page swap).

**Meetings:**
- `MeetingsPage.tsx` — stage empty when unlocked but no faculty/group; Schedule hidden until ≥
  one action enabled; dashed rows only when action available; copy fixes (group meeting label,
  counter-proposal text).

**Verification:**
- `pnpm --filter web build:check` (tsc + vite) — green.
- No `apps/api` files changed.
- Live viewport harness + both themes: pending owner session on port 5173 (`__viewport.html` at
  `/dashboard,/dashboard/application,/dashboard/submission,/dashboard/assessment,/dashboard/meetings`,
  390/768/1024/1440, light + dark).

### V4 re-pass follow-up — header, empty centring, copy, skeleton timing (2026-08-22)

Owner feedback pass: drop student PageHeader descriptions, hairline icon well (no primary glow),
centre gate empties in the app content column (not full viewport), rename Application Phase →
Applications, fix Submission/Meetings skeleton-before-empty timing, first+last name on Home.

**Shared layout:**
- `PageHeader.tsx` — icon well `rounded-lg border border-border bg-surface text-primary` (hairline, no glow).
- `PageEmptyRegion.tsx` + `StudentPageContent` — centre empties/skeletons in `max-w-6xl` content rail.
- `displayName.ts` — `displayNameForGreeting()` (first + last token).
- `StudentPageSkeletons.tsx` — `SubmissionPageSkeleton`, `MeetingsPageSkeleton` (app-card margins).

**Home:**
- `DashboardPage.tsx` — `Hey, {first last}` greeting; error empty via `PageEmptyRegion`; missing
  `queryKeys` import restored.

**Application:**
- `ApplicationPhasePage.tsx` — title **Applications**; no PageHeader description; gate empties
  `size="lg"` + `PageEmptyRegion`.
- `PathChoice.tsx` — removed redundant blue "Application" eyebrow above H1.
- `constants.ts` — student nav label **Applications**.

**Submission:**
- `SubmissionPage.tsx` — gate empties via `PageEmptyRegion`; skeleton only on `initializing` and
  post-gate `loadingWindows` (not before enrolment/project gates).

**Assessment:**
- `AssessmentPage.tsx` — all gate/pre-submit empties via `PageEmptyRegion`; PageHeader description removed.

**Meetings:**
- `MeetingsPage.tsx` — skeleton only when track/windows unresolved or when scheduling is possible
  and meetings data still loading; locked/stage empties render immediately; `PageEmptyRegion`
  `belowHeader` + indigo/lg parity with Submission/Assessment.

**Verification:**
- `pnpm --filter web build:check` — green (2026-08-22).
- No `apps/api` files changed.

### V4 re-pass follow-up — student subpages, modals, and sub-sections (2026-08-22)

Audit confirmed gate-level routes were polished but application workspace internals, home
no-enrolment empty, assessment pre-submit skeleton timing, and inline panel empties were not.
This pass extends the same standards into sub-flows.

**Home sub-sections:**
- `StudentDashboard.tsx` — no-enrolment empty upgraded to `theme="indigo" size="lg"` + British copy.

**Application sub-flows:**
- `GroupFormation.tsx`, `GroupCard.tsx`, `RequestsPanel.tsx`, `MyApplications.tsx`,
  `ApplicationWorkspace.tsx` — `GlassCard` → `SurfaceCard`; search/no-results → `EmptyState size="sm"`.
- `PathChoice.tsx` — carry-forward pending card eyebrow removed; title clarified.
- `CarryForwardPicker.tsx` — dialog empty → `EmptyState`.
- `Marketplace.tsx` — filter/empty marketplace states `size="sm"`.
- `ApplicationPhasePage.tsx` — restart confirm copy no longer says "application-phase".

**Submission sub-panels:**
- `SubmissionPage.tsx` — leader-only and window-closed panels use `SurfaceCard` + `EmptyState size="sm"`.

**Assessment sub-content:**
- `AssessmentPage.tsx` — pre-submit gate shows immediately (no skeleton flash); loading copy
  "Checking for submitted work…"; grade-total eyebrow → plain heading; artifact meta de-shouted.

**Still intentionally lighter (functional, not gate-level):**
- ~~`RawUploadForm` / submission upload chrome retains form-specific styling~~ — **completed in final pass below**.
- ~~Dead `MeetingRequests` panel export~~ — **removed**; only `MeetingRequestDialog` remains.

**Verification:**
- `pnpm --filter web build:check` — green (2026-08-22 subpage pass).

### V4 re-pass final — submission chrome, dead code, home/meetings polish (2026-08-22)

Completes the remaining student UX items deferred from the subpage pass.

**Submission (full chrome):**
- `SubmissionPage.tsx` — `RawUploadForm`, `FileDropZone`, `SubmissionDossier` restyled: `SurfaceCard`,
  `rounded-lg`, sentence-case labels, `Button` `loading` prop; no `GlassCard` / `shadow-primary` / `rounded-2xl`.
- `SubmissionComponents.tsx` — removed dead `Confetti`; calmer `SubmissionProgress` (no shimmer/glow);
  `ContextInfoRow` aligned with guide typography.

**Application cleanup:**
- `MeetingRequests.tsx` — removed unused `MeetingRequests` panel (dead duplicate of Meetings page);
  dialog only; `Button loading` on send.

**Home + meetings section polish:**
- `TrackWorkspace.tsx`, `PriorityAction.tsx`, `StudentPanelCard.tsx` — redundant uppercase eyebrows removed.
- `MeetingsPage.tsx` — section headings sentence-case.
- `Marketplace.tsx` — research areas label de-shouted.

**Verification:**
- `pnpm --filter web build:check` — green (2026-08-22 final pass).
- No student `GlassCard`, `Confetti`, `rounded-2xl`, or `shadow-primary` remnants under `pages/student/`.

### V4 correction pass — sidebar spheres, empty gates, centering (2026-08-22)

Owner feedback after the student polish: sidebar spheres vanished, Application/Meetings still showed locked chrome instead of empty cards, empties sat high in the app card, Home icon was boxed, PathChoice H2 matched PageHeader size, skeletons felt cluttered.

**Sidebar (critical revert):**
- `constants.ts` — restored per-route student nav accents (Home indigo, Applications purple, Submission teal, Assessment gold, Meetings cyan). Flattening to `PRIMARY_NAV` had collapsed `ShellBackdrop` spheres (keyed by colour). ThemeToggle left as landing-aligned instant Sun/Moon.

**EmptyState + centering:**
- `EmptyState.tsx` — `md`/`lg` use dashed hairline border; bare icon (no filled well).
- `PageEmptyRegion.tsx` — `flex-1` fill of app card; added `StudentPageRoot` (`flex min-h-full flex-col`) so empties centre in the framed canvas.

**Gates (match Submission/Assessment):**
- `ApplicationPhasePage.tsx` — when enrolled but window closed and no path: full empty card only (no PathChoice / Closed chip).
- `MeetingsPage.tsx` — locked / pre-assignment / error: full empty card only (no PageHeader / tabs).

**Home + type hierarchy:**
- `PageHeader` — `iconVariant="bare"`; student Home uses bare GraduationCap sized to the title.
- `PathChoice.tsx` — heading `text-lg sm:text-xl` so it sits under Applications.

**Skeletons:**
- `StudentPageSkeletons.tsx` — calm Submission / Meetings / Assessment shells; Assessment uses the shared skeleton.

**Verification:**
- `pnpm --filter web build:check` — green.
- Live verify pending owner on 5173 (`__viewport.html`, light + dark). Faculty V5 remains blocked until this pass is accepted.

### V4 correction re-pass — centre chain, skeletons, home empty (2026-08-22)

Owner screenshots: empties/skeletons only horizontally centred; Applications title flashed during load; Submission/Assessment/Meetings skeletons read as a cluttered clump; Home Recent applications empty needed a full-bleed dashed section without a side/top title.

**Vertical centre (height chain):**
- `AppLayout.tsx` — content wrapper `flex min-h-full flex-col`; route `motion.div` `flex flex-1 flex-col` so page roots can fill the app card.
- `PageEmptyRegion.tsx` — `StudentPageRoot` is `flex flex-1 flex-col` (not only `min-h-full`).

**No title flash:**
- `ApplicationPhasePage.tsx` — loading returns skeleton only (no `PageHeader title="Applications"`).

**Calm centred skeletons:**
- `StudentPageSkeletons.tsx` / `ApplicationPhaseSkeleton.tsx` — `StudentPageRoot` + `PageEmptyRegion`; few blocks, `gap-8`, no real page title.

**Home Recent applications empty:**
- `ApplicationsSection.tsx` — empty: full-width dashed section (`min-h` 280–320px), no “Recent applications” heading; `EmptyState` `sm` centred inside. List state keeps title + View all.

**Verification:**
- `pnpm --filter web build:check` — green (2026-08-22 re-pass).
- Owner re-verify on 5173 before Faculty V5.

### V5 — Faculty pages (2026-08-22)

Faculty premium UX pass across Home + five shared routes. Coordinator Home and Control Panel explicitly **deferred**; shared route components polish automatically for coordinator.

**Student contract inherited:** `SurfaceCard`, dashed `EmptyState`, `StudentPageRoot`/`PageEmptyRegion` gates, calm centred `FacultyPageSkeletons`, no title flash during skeleton, `toastAfterClose`, `Button loading`, Dialog blur (`bg-black/80 backdrop-blur-sm`), bare Home `PageHeader` icon, British production copy, multi-colour nav unchanged.

**F0 — Primitives:**
- `FacultyPageSkeletons.tsx` — centred shells for Projects, Applications, Assessment, Meetings, Panel Duties.
- `SurfaceCard.tsx` — accepts div props (`onClick`, `style`) for clickable tiles.

**F1 — Home:**
- `FacultyDashboard.tsx` — GlassCard → SurfaceCard; sentence-case stat labels; section empties via `EmptyState`; meeting-request banner deep-link fixed → `/dashboard/faculty/meetings`.
- `DashboardPage.tsx` — faculty Home `iconVariant="bare"`.

**F2 — Projects:**
- `ProjectsPage.tsx` — gate empty via `PageEmptyRegion`; error EmptyState; dashed canonical empties; `toastAfterClose`.
- `ProjectCard.tsx`, `ProjectForm.tsx`, `ProjectDetailsModal.tsx` — SurfaceCard / Dialog polish; `Button loading`.
- Removed dead `ActiveProposalEmptyState.tsx`.

**F3 — Applications:**
- `FacultyApplicationsPage.tsx` + Join/Extension/Carry panels — SurfaceCard, skeleton without title flash, empty vs filtered-out, humanised status badges, `toastAfterClose`.

**F4 — Assessment:**
- `AssessmentPage.tsx` — SurfaceCard rows, honest empty copy, `filtered-out` state, primary accent (amber warnings only).
- `SoloGradingModal.tsx`, `GroupGradingModal.tsx` — de-shouted labels, `rounded-lg`, `Button loading`, `toastAfterClose` on grade save.

**F5 — Meetings:**
- `MeetingsPage.tsx` — no-assignment gate (full empty only); `FacultyMeetingsPageSkeleton`; query error Retry; British copy; no `shadow-primary` on Schedule CTA; dialog `toastAfterClose` + `Button loading`.

**F6 — Panel Duties:**
- `PanelDutiesPage.tsx` — SurfaceCard duties, bare icon PageHeader, `FacultyPanelDutiesPageSkeleton`; `MarksSheet` → Dialog with blur contract, design-system `Input`, `toastAfterClose`.

**Verification:**
- `pnpm --filter web build:check` — green (2026-08-22).
- Live verify pending owner on 5173 (`__viewport.html`, faculty Home + five routes, light + dark). Control Panel not in scope.

### V5 follow-up — faculty home + empty-state corrections (2026-08-22)

Owner screenshots: Home felt flat vs student; Applications tab empties floated without dashed bounds and selects were too dark; Assessment/Panel Duties empties sat high (Panel Duties also flashed the title).

**Faculty Home redesign:**
- `FacultyDashboard.tsx` — student-parity command centre: metric tiles, track selector (when multiple tracks), `TrackPathTimeline` + `TrackDomCard` (mark distribution) for the selected track, grading progress beside DOM, and always-visible dashed sections for MoM / meetings / pending applications / panel duties (never hide empties).
- **Correction (2026-08-22):** `facultyDashboardService.ts` now returns **all finalized active tracks** (not only tracks with faculty projects) and system-wide application/submission/assessment windows — faculty Home track workspace loads regardless of supervision. Empty MoM/meetings/applications/panel sections are **title-less full-width dashed boxes** (student Recent applications pattern); track gate uses full-width `DashedEmptyRegion`, not centred `EmptyState`.

**Applications empties + filters:**
- `DashedEmptyRegion.tsx` — full-bleed dashed subsection empty (student Home pattern).
- Applications / Join / Extensions / Carry-forward tabs use it; filter selects use `bg-surface` (not near-black `bg-background`).
- **Correction:** Applications tab hides the filter bar when there are zero applications and no active filters/search; sub-tab panel titles hidden on empty (dashed-only).

**Centring gates:**
- `AssessmentPage.tsx` — empty roster via `StudentPageRoot` + `PageEmptyRegion`.
- `PanelDutiesPage.tsx` — empty duties = full empty card only (no PageHeader title flash).

**Verification:**
- `pnpm --filter web build:check` — green.
- API `facultyDashboardService` track/window scope updated; `p9a5/facultyDashboard.test.ts` adjusted.
- Owner re-verify on 5173. **API change must be committed/deployed to Render before live verify.**

### V5 follow-up — window-based page activation (2026-08-22)

Page “active” gates no longer key off content emptiness. They unlock from the relevant window’s **startDate** onward for the rest of the term (`hasOpened` / `useTracksWindowPhase`).

**Faculty:**
- Projects — proposal window started
- Applications / Meetings — application window started
- Assessment — first submission window started (empty roster → dashed in-page empty, not chrome-less gate)
- Panel Duties — still content-only (unchanged)

**Student:**
- Applications / Meetings — application window started
- Submission / Assessment — first submission window started (pre-assignment empties stay in-page with header once the phase has begun)

**Shared:** `apps/web/src/hooks/useTracksWindowPhase.ts`

### V5 — Coordinator Home + Control Panel (2026-08-22)

**Superseded for homes by Phase 2 revamp (`Home-Page-Rewamp.md` Phase 2, owner 2026-08-26).** The
`StatsCards`/`HeroMetrics` work below is obsolete on current code. **Control Panel portion deferred
to Phase CP** pending Phase 2.1 home polish acceptance.

Coordinator and institute-admin/global-admin stats homes + full Control Panel subtree premium pass (deferred portion of V5).

**C0 — Primitives:**
- `DashboardPage.tsx` — bare `PageHeader` icon for all ops roles (coordinator, admin, institute-admin, view-only); calmer greeting punctuation.
- `dialog.tsx` — `data-lenis-prevent` on `DialogContent` (fixes Create Window mouse-wheel scroll under Lenis); `rounded-lg`.
- `ConflictWarningModal.tsx` — `bg-black/80 backdrop-blur-sm` parity; design-system buttons.
- `LoadingSkeletons.tsx` — calm CP skeletons (windows, panels, wizards, extensions).
- `toastAfterClose` wired on window create/edit modal, bulk wizard create, extension approve/reject.

**C1 — Shared stats home (Coordinator / Institute-admin / Admin):**
- `HeroMetrics.tsx` — StudentMetrics-parity tiles; removed fake `+12%` trend; sentence-case labels; `Reveal` entrances.
- `ProgressSection.tsx` — quieter type; `EmptyState` for empty programme distribution; token-based donuts.
- `WindowsTimeline.tsx` — `DashedEmptyRegion` empty; theme-safe marker rings; British dates.

**C2 — Control Panel hub:**
- `ControlPanelLanding.tsx` — `SurfaceCard` ops tiles (primary-led); no watermark icons / framer marketing tiles.
- `ControlPanelHome.tsx` — bare header, no description flash during skeleton.

**C3 — Windows + wizards:**
- `ManageWindowsPage.tsx` — bare header; `toastAfterClose` on modal save.
- `WindowCreationModal.tsx` — standard Dialog (modal=true); Lenis wheel scroll via shared Dialog contract.
- `WizardShell.tsx` — compact shared chrome (slim header/footer, step rail, `data-lenis-prevent` scroll pane).
- `SemesterPlanWizardPage.tsx` / `IndividualWindowWizardPage.tsx` — migrated to `WizardShell`; more content viewport.
- `ISTClock.tsx` — compact chip variant for wizard rail.

**C4 — Ops pages:**
- `ExtensionApprovalsPage.tsx` — `SurfaceCard`; empty vs filtered-out; `bg-surface` selects; dialog `Button loading`.
- `GradeReleasePage.tsx` — `SurfaceCard`; bare header.
- `AnalyticsPage.tsx` — skeleton loaders; bare header.
- `ExportsPage.tsx` / `PanelsPage.tsx` — bare headers; Panels modal blur `bg-black/80`.
- All CP sub-pages — dropped long `PageHeader` descriptions; British sentence-case titles.

**Carry-over (same batch):**
- React Query window key split (`listByTrack` / `proposalOpen`) — Projects crash fix.
- `TrackPathTimeline.tsx` — back-button scroll paging fix.

**Verification:**
- `pnpm --filter web build:check` — green (2026-08-22).
- Live verify pending owner on 5173 (`__viewport.html`, coordinator Home + every CP route, Create Window wheel scroll, wizard slim chrome, light + dark).

### H2 — Home page revamp Phase 2 (2026-08-26)

Owner implemented `Home-Page-Rewamp.md` Phase 2: `StatsCards` retired; shared `TrackCard` +
`PhaseBlock`/`ScopeToggle`; role-specific homes (`AdminDashboard`, `InstituteAdminDashboard`,
`CoordinatorDashboard`, `FacultyDashboard`, `StudentDashboard` updates). Phase 1 window sequencing
assumed done per owner.

**Verification:** owner live review; structural direction accepted; polish gaps filed as H2.1.

### H2.1 — Home page polish (2026-08-26)

Owner feedback addressed — execute before Control Panel (Phase CP):

**Shared primitives:**
- `TrackPathTimeline.tsx` — native horizontal scroll all viewports (`overflow-x-auto`, `data-lenis-prevent`); desktop arrow buttons removed; narrower edge fades only when off flush start/end; focus step 0 scrolls to origin (no first-step clip).
- `TrackCard.tsx` — track picker always visible (single track included); compact meetings block.
- `PhaseBlock.tsx` — smaller phase/count typography (space-efficient metrics).
- `homeSkeletons/` — `AdminHomeSkeleton`, `InstituteAdminHomeSkeleton`, `CoordinatorHomeSkeleton`, `FacultyHomeSkeleton`, `TrackCardSkeleton`, `CompactCardSkeleton`, `CompactMetricStrip`, `OnboardingFunnel`.

**Global admin (`AdminDashboard.tsx`):**
- Compact KPI strip replaces hero stat cards; visual sign-up funnel with proportional bars + bottleneck hint; Manage button removed; institute stats as compact strip; `DashedEmptyRegion` for empty funnel/fleet; `AdminHomeSkeleton` + inline `TrackCardSkeleton`.

**Institute admin (`InstituteAdminDashboard.tsx`):**
- Billing + recent activity compact inline cards with in-place `CompactCardSkeleton` (no pop-in); `InstituteAdminHomeSkeleton` for first load.

**Coordinator + faculty:**
- Role skeletons; track picker always; partial-error retry on track card vs worklist.

**Student:**
- `StudentDashboardSkeleton` mirrors current layout (no vanity metric tiles); no-enrolment uses `DashedEmptyRegion`; track picker unchanged (already always shown via `TrackWorkspace`).

**Verification:**
- `pnpm --filter web build:check` — green (2026-08-26).
- Live verify pending owner on 5173 (`__viewport.html`, all five roles, timeline scroll without arrows, institute admin no card pop-in, light + dark).

### CP — Control Panel premium pass (2026-08-26)

Builds on V5 C2–C4 baseline (2026-08-22); owner acceptance after H2.1. Second pass: sub-page polish,
wizard sizing/stepper, skeleton parity, empty-state canon, and hub tile tuning.

**Prerequisite:** H2.1 `DONE` (2026-08-26).

**C2 — Hub:**
- `ControlPanelLanding.tsx` — `SurfaceCard static` (no hover lift); tile titles `text-lg sm:text-xl`; "External evaluation panels" label.
- `ControlPanelHome.tsx` — bare header; `ControlPanelHubSkeleton` on first load.

**C3 — Windows + wizards:**
- `ManageWindowsPage.tsx` — split Create button (main click = navigate; chevron-only toggles menu); mobile menu same pattern.
- `WindowsList.tsx` — `DashedEmptyRegion` empty state.
- `WizardShell.tsx` — fixed shell height (`min(720px, 100dvh−12rem)`); mobile horizontal scroll step strip; desktop vertical rail with IST clock; no sidebar/main divider; stepper connector line confined to icon column behind opaque icons; `WizardStepContent` wrapper.
- `IndividualWindowWizardPage.tsx` / `SemesterPlanWizardPage.tsx` — shared `WizardShell`; `PHASE_COLORS` from `phaseColors.ts` (proposal warm amber, not error red).
- `LoadingSkeletons.tsx` — `WizardSkeleton`, `WindowsListSkeleton`, hub + ops page skeletons aligned to new layouts.

**C4 — Ops pages:**
- `PanelsPage.tsx` — "External evaluation panels"; `ControlPanelScopeBar` horizontal institute+track pickers; `DashedEmptyRegion` empties; `PanelsSkeleton`.
- `ExtensionApprovalsPage.tsx` — scope bar pickers; `DashedEmptyRegion`; `ExtensionsSkeleton`.
- `GradeReleasePage.tsx` — refreshed status cells (icon+text vs pill overload); removed waiting copy; `GradeReleaseSkeleton`.
- `AnalyticsPage.tsx` — header icon; dashed empty/card polish; `AnalyticsPageSkeleton`.
- `ExportsPage.tsx` — header icon; `ExportsPageSkeleton`.
- `ControlPanelScopeBar.tsx` — shared horizontal scope picker for panels/extensions.

**Verification:**
- `pnpm --filter web build:check` — green (2026-08-26).
- Owner accepted CP pass (2026-08-26). Live re-check on 5173 optional: coordinator Home → every CP route, Create Window wizard (desktop stepper + mobile strip), split Create button, light + dark.

### V6 — Admin + institute-admin ops (2026-08-26)

**Prerequisite:** V1, H2.1, CP `DONE`. Homes and Control Panel out of scope. Billing portal + invoice: owner-accepted, not restyled. Admin Checkout deleted — not restored.

**V6.0 primitives:**
- `Input.tsx` default `bg-surface` (kills dark wells on Feedback and shared fields).
- Sidebar inactive nav: `dark:text-[oklch(78%_0.012_260)]`. Master Control / Institute Registry active accent `oklch(62% 0.10 240)` so it reads on dark.

**Eligibility:** calm ops flow — bare header, compact step labels, hairline selection tiles, dashed dropzone, review table. No GlassCard / decorative motion.

**Term Plan:** `actionsGrow` so institute picker / Past terms / New term stay one row; GlassCard → SurfaceCard on list/detail/archive/wizard `StepShell`; `toastAfterClose` on create/archive.

**Feedback / Promo / Enrolments / Notifications:** surface search; drop nested glass; promo list `max-w-6xl`; enrolments dashed empties + skeletons; Notifications consistency (bare header).

**Master Control:** four stat cards removed; outer glass card gone; viewport-locked shell (tabs + toolbar frozen, table body scrolls); Add User `variant="primary"`; solid filled active tabs; quieter role chips; left-aligned columns; larger avatar initials; audit toolbar one row. Institute Registry inherits the same shell (read-only, no Audit).

**Verification:** `pnpm --filter web build:check` — green (2026-08-26). Live verify on 5173 (`__viewport.html`, admin + institute-admin ops routes, Master Control fill-height, Eligibility flow, light + dark).

### V7 — View-only (2026-08-26)

**Prerequisite:** V6 `DONE`.

- Home = institute-admin `TrackCard` at `scope="total"` — no billing/plan or recent-activity cards.
- Student / Faculty Performance / Mark Distribution: `max-w-6xl`, bare headers.
- Institute Registry: Master Control shell polish, read-only, no Audit tab.

**Verification:** `pnpm --filter web build:check` — green (2026-08-26). Live verify on 5173 (view-only home + four sidebar routes, light + dark).

### V8 — Profile + Settings merge (2026-08-26)

**Prerequisite:** V1 `DONE`.

- Settings merged into Profile (identity hero, Academic / Details / Account / Calendar sections).
- `/dashboard/settings` redirects to `/dashboard/profile`.
- Sidebar profile popover: Settings link removed (Profile is the single destination). Billing popover link unchanged for institute-admin.

**Verification:** `pnpm --filter web build:check` — green (2026-08-26). Confirm old settings bookmarks redirect; calendar still reachable from Profile for non-view-only roles.

### V9 — Navigation-transition audit and polish (2026-08-26)

**Prerequisite spot-check:** V2–V8 all `DONE` in this file (V8: Settings merge + `/dashboard/settings` redirect; V3 retroactively marked).

**V9.0 inventory (code, then walk):** logout was `window.location.href = '/login'` (VD8 is landing); no `pageshow` bfcache guard; AppLayout 150ms fade ignored reduced-motion; landing→enroll overlay had no failsafe if the 180ms animation never completed; theme path lists already in sync (`PublicRouteThemeGuard` / `index.html` FOUC / `OnboardingFunnelThemeGuard`); `AuthGuard`+Login already bounce authenticated visitors off `/login`; `consumeReturnTo` already rejects non-`/dashboard` paths; FAQ accordion is React state only (no hash history).

**Fixes:**
- `authStore.ts` — explicit logout uses `window.location.replace('/')` (full document, drops this history entry). `pageshow` + `event.persisted`: if storage has no session and the restored path is `/dashboard*` or `/billing*`, replace to `/`. Cross-tab `srm-session:cleared-elsewhere` inherits the new destination. `SessionExpiredOverlay` untouched (O3).
- `LandingPage.tsx` — skip the enroll overlay when reduced-motion **or** `document.hidden`; 250ms failsafe `navigate` so a suspended animation cannot leave the CTA dead.
- `AppLayout.tsx` / `LoginPage.tsx` — `useReducedMotion()` skips incoming fade / sheet rise.
- `AuthCallbackPage.tsx` — reduced-motion skips the 2s success splash (navigate immediately); success icon no longer enters from `scale(0)`.

**Walk on 5173 (logged out, agent-browser):**

| Seam | Result |
|---|---|
| 1 landing ↔ login | pass — Login shows "Welcome back"; wordmark → `/` |
| 2 landing ↔ legal | pass — `/privacy` `/terms` `/contact` `/cancellation` `/refund` all `scrollY=0`; Privacy nav Pricing → `/#pricing` (`#pricing` top ≈ 40px) |
| 3 landing → dashboard (already-auth) | not walked (no session in this browser) — unauthenticated `/dashboard` → `/login` pass |
| 4 landing ↔ enroll | pass — bare `/enroll` shows two-tier picker; `/enroll?tier=standard` skips picker; "Start a pilot" → `/enroll?tier=standard` |
| 5 dashboard → landing wordmark | code: Sidebar + mobile header already `Link` to `ROUTES.HOME` — live click needs a signed-in session |
| 6 logout → landing | unit test + code; live Sign out needs a signed-in session |
| 7 bfcache / Back after logout | code (`replace` + `pageshow`); live Back needs a signed-in session |
| 8 OAuth / resume | `returnTo` still `/dashboard`-prefixed; calendar callback dest unchanged; `/resume` and `/billing` still outside AppLayout |
| 9 404 | pass — `/this-is-not-a-route` → `/login` |

**Viewports:** `__viewport.html` login + landing at 390/768/1024/1440 — iframe `scrollWidth−innerWidth ≤ 0`. Reduced-motion: code paths above; OS emulation not run in this headless session.

**Verification:** `pnpm --filter web exec vitest run src/stores/authStore.test.ts` — 6 pass (incl. logout → `/`, not `/login`). `pnpm --filter web build:check` — green. No `apps/api` change. Owner: after signing in on 5173, confirm sidebar wordmark stays logged-in on `/`, then Sign out lands on `/` and Back does not flash the dashboard.

### V10 — Cross-cutting QA pass (2026-08-27)

**Prerequisite spot-check:** V9 `DONE` in this file (logout → `/`, bfcache `pageshow`, reduced-motion, enroll overlay failsafe).

**V10.0 leftover inventory (grep, then act):**

| Hit | Disposition |
|---|---|
| `InstituteEnrollLandingPage` `font-extrabold` + hardcoded `#2E2A26` | Fixed — `font-bold` + `FUNNEL_INK`; Institution-wide badge (not Popular) |
| `font-black` IST clock + Feedback chip | Accepted — mono/data numerals, not display headings |
| `GlassCard` live call sites | `DomDistribution` / `RubricsViewer` → `SurfaceCard`; barrel export removed |
| Dead `GlassCard` consumers | Deleted with their exclusive files (`InstituteFleetSection`, `QuickActionCard`, assessments/submissions cluster, `NoAssignmentMessage`, `CommandPalette`, `GlowButton`) |
| Dead routes `AssessmentsPage` / `SubmissionsPage` | Deleted; `App.tsx` + `ROUTES` cleaned; e2e/lighthouse/manifest/`sw.js` remapped to `/dashboard/assessment` and `/dashboard/profile` |
| Unused CustomCursor / GradientBorderBox | Deleted (barrel-only leftovers) |
| Notifications inbox | Dashed empty/error regions; British "Could not" / "it will" |
| `CalendarCallbackPage` | Aligned to AuthCallback tokens + British ellipsis; effect abort on unmount |
| `CalendarConnectCard` / `SessionExpiredOverlay` | Product tokens, `rounded-lg`, primary well (O3 overlay behaviour unchanged) |
| `ProjectRegistryModule` sheet title | `font-black` → `font-bold` |
| Funnel `#2E2A26` / cream | Accepted — `FUNNEL_INK`, not dashboard terracotta Tailwind keys |
| Manrope/Geist woff2 | None on disk; comments in `index.css`/`index.html` only |
| Doctor unused-file cluster | Deleted confirmed orphans (legacy CP `StatsCards`/`HeroMetrics`/`WindowsTimeline`/`useStats`, `groupService` web client, `windowChecker`/`useWindowStatus`, `AssessmentSkeleton`, `TimelineStatus`, `usePrefetch`, `useElementHeight`, `WindowStatusRow`, `codeGenerator`, `razorpayLegal`, `animations.ts`) |
| `packages/config` SRM-AP + `/assessments` | Accepted — unused by `apps/web` |

**V10.2 react-doctor:** score **42 / 100 Critical**, 429 files, 562 issues (51 errors). Ran with portable Node 22.16.0 (`npx` native bindings fail on the repo's Node 21.7.1).

- **Fixed:** `CalendarCallbackPage` effect cleanup (`effect-needs-cleanup` / set-state-after-await); direct `Badge`/`Progress` imports (no barrel) on files this phase already touched.
- **Accepted, no new refactor track:** 40 `no-layout-property-animation` (pre-existing Framer width/height); 5 `no-ref-current-in-render`; 2 `no-impure-state-updater` in onboarding OTP (already-rebuilt funnel; behaviour-changing to "fix"); remaining a11y/perf/maintainability warnings are codebase-wide.

**V10.1 `__viewport.html` 390/768/1024/1440** on 5173 (iframe `scrollWidth − innerWidth ≤ 0` everywhere measured):

| Surface | Dark | Light |
|---|---|---|
| `/` landing | pass (overflow −6) | pass (overflow −6; `dark` class off) |
| `/login` | pass (0) | pass (0) |
| `/privacy` `/terms` `/contact` `/cancellation` `/refund` | pass (−6) | LegalPageLayout inheritance; light not re-walked per page — public zone key is isolated |
| `/enroll` picker | funnel cream (own tokens); overflow 0; Institution-wide badge | funnel stays light |
| `/enroll?tier=standard` | skeleton, overflow 0 | funnel stays light |
| `/verify/not-a-real-document` | "Document not found", overflow 0 | — |
| `/dashboard` unauthenticated | → `/login` | — |
| 404 `/this-is-not-a-route` | → `/login` | — |
| 390 landing "Open menu" | click; overflow still −6 | — |

**V10.1 role sweep — completed 2026-08-27 in a follow-up pass**, using `apps/api/src/scripts/dev-login.ts` to mint real JWTs for the six seeded test users (`--role student|faculty|coordinator|admin|view-only|institute-admin`) against the local API (port 3001, same `.env`/Mongo as production data) and `agent-browser` driving the local frontend (port 5173) directly. First pass measured `document.documentElement.scrollWidth − window.innerWidth` at 390/768/1024/1440 on every sidebar route, dark theme, after polling `#root` for >40 chars of rendered text (a weak gate — the sidebar chrome alone clears it before page content mounts; not a reliable "content loaded" signal on its own). That pass came back 0 everywhere for every role/route, including `/billing`, and 4 of the ~45 surfaces (student home, faculty assessment empty state, admin Master Control, institute-admin home) were separately screenshotted at 390 and 1440 as an independent visual check — not all of them, and the screenshots are what actually confirm those 4 render real content rather than a loader.

**The document-level metric was structurally blind and got caught before being trusted:** `AppLayout.tsx:147` wraps the whole shell in `h-screen overflow-hidden`, so `document.documentElement` can never register overflow regardless of what's happening inside — the 0-everywhere result on every dashboard route was a property of the harness, not evidence the pages were clean. Re-ran with an element-level check instead (scan `main`'s descendants for `scrollWidth > clientWidth` with `overflow-x: visible`) against the highest-risk surfaces: student/institute-admin Home (shared component across every role), the Master Control User Management table, and the faculty Applications table, at 390/768/1024/1440. Home surfaced two hits, both traced to their exact culprit element and identified as intentional negative-margin full-bleed techniques, not bugs — a `-mx-8`/`-mt-8` sticky "Welcome back" header bleeding to the card's edge, and TrackPathTimeline's own `-mx-1` scroll-fade wrapper (the timeline already has its own contained `overflow-x-auto` — this is H2.1's accepted "timeline scroll" pattern, not new). Both were already visible and un-clipped in the earlier screenshots. Master Control and faculty Applications came back with zero hits at every width.

| Role | Routes walked (document-level pass) | Element-level re-check |
|---|---|---|
| student | Home, Applications, Submission, Assessment, Meetings, Notifications, Profile, Settings — dark **and** light | Home: 2 hits, both traced to known-accepted negative-margin patterns |
| faculty | Home, Projects, Applications, Assessment (screenshot-verified empty state), Meetings, Panel Duties, Notifications, Profile, Settings | Applications table: 0 hits |
| coordinator | `/dashboard`, `/dashboard/control` hub + its 6 sub-pages (Manage windows, Panels, Extensions, Exports, Analytics, Grade release) — **not** re-walked under the coordinator session for Projects/Applications/Assessment/Meetings/Panel Duties (same routes as faculty, verified under that session instead); `control/wizard` and `control/individual` were not visited at all | not re-checked |
| admin | Home, Eligibility Upload, Term Plan, Feedback, admin Control Panel, Notification Rules, Institute Enrolments, Promo Codes, Master Control (screenshot-verified — live System Users table + `ProjectRegistryModule` tab), Notifications, Profile | Master Control table: 0 hits |
| view-only | Home, Student Performance, Faculty Performance, Mark Distribution, Institute Registry, Profile | not re-checked |
| institute-admin | Home (screenshot-verified, dark + light, 390 + 1440), Term Plan, Eligibility Upload, admin Control Panel, Master Control, Profile, `/billing` (top-level, no chrome) | Home: same 2 accepted-pattern hits as student Home |

Theme: dashboard color mode doesn't reflow layout width, so light was walked (document-level pass) for student's full route list and spot-checked via screenshot for institute-admin home; other roles weren't re-walked in light. Given the document-level pass's blind spot, the honest summary is: **no page-breaking horizontal overflow was found on the surfaces actually re-checked with a metric capable of detecting it** (Home × 2 roles, one data table × 2 roles) — the remaining ~40 surfaces have only the structurally-blind document-level reading plus, for 4 of them, a direct screenshot. Not a full clean bill for every route; a reasonable spot-check given Home is shared across every role's dashboard shell and both data tables checked came back clean.

**Blocking screens (frozen-DNS modal, billing lockout):** not live-triggered — doing so needs flipping the shared "SRM University AP" test institute's `accessState` (`active` → `frozen-pending-dns` / `suspended-non-payment`), which the harness's own safety classifier correctly declined as a mutation outside read-only QA scope. Verified by code inspection instead: `InstituteFrozenDnsModal.tsx` and `InstituteBillingLockout.tsx` have zero hits for hardcoded hex, `GlassCard`, or legacy chrome, and both use `w-full max-w-xl` / `min-w-0` / responsive `px-4 sm:px-8` — the same reflow pattern verified live elsewhere. Owner: trigger live once by toggling a real (non-shared, or disposable) institute's `accessState` if a pixel-level check is wanted; code-level pass otherwise stands.

**Badge copy (owner-reviewed 2026-08-27):** `InstituteEnrollLandingPage`'s "Popular" → "Institution-wide" badge and its placement on the Institution tier (`popular: true`, `InstituteEnrollLandingPage.tsx:48`) is correct and confirmed by the owner — not a leftover, no further action.

**Post-sweep fixes (found by the sweep, not pre-existing V10.0 items):**

- `Textarea.tsx` used `bg-background` (page-ground token) instead of `bg-surface` — the same well-inside-a-card bug `Input.tsx` avoided. 13 consumers repainted onto the correct token. Its unused `variant="glass"` (zero call sites, `bg-white/50`/`border-slate-200` — banned chrome) deleted rather than fixed, matching V10.0's own "delete unreachable, don't restyle" rule.
- `/dashboard/assessments` and `/dashboard/submissions` were live bookmarkable URLs before their pages were deleted this phase; an authenticated visit now falls through to the "Invalid route!" catch-all instead of landing somewhere useful. Added two `<Navigate>` routes to the current singular `/dashboard/assessment` / `/dashboard/submission`, both `AuthGuard requiredRole="student"`. Better for a student's stale bookmark (lands on the real page instead of bouncing); neutral for every other role (still bounces off AuthGuard to "Invalid route!", same end state as before, one extra redirect hop).

**V10.3:** issues the sweep/doctor found in already-touched files (callback abort, dashed notifications, leftover dead-file deletes, the two items above). No new visual system.

**Verification:** `pnpm --filter web build:check` — green (2026-08-27, twice: once after the original deletions, once after the Textarea/route fixes). No `apps/api` change — no Render deploy needed before visual verify. This track ends here.

