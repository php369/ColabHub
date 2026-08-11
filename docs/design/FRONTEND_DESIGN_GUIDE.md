# ColabHub Frontend Design Guide

**Created:** 2026-08-11 · **Status: canonical.** Read this in full **before executing any
`MONETIZATION_PLAN.md` (M\*) or `PREMIUM_UX_PLAN.md` (V\*) phase that touches frontend code**, and
before any other frontend work that changes look, layout, motion, or scroll behavior. Where this
guide conflicts with `SIGNAL_DESIGN_SYSTEM.md`, this guide wins (that doc keeps token *values*;
this one owns usage, typography, motion, scroll, and verification).

**Reference implementation** (approved by the owner 2026-08-11, refined same day — match its quality
bar, patterns, and restraint): the public surfaces — `pages/public/LandingPage.tsx`,
`components/layout/{Footer,PublicNav}.tsx`, `pages/legal/LegalPageLayout.tsx` (+
`LegalPageSkeleton.tsx`), `pages/legal/VerifyDocumentPage.tsx`, `pages/auth/LoginPage.tsx`,
`components/auth/{LoginLayout,AuthVisual}.tsx`, `components/common/SRMPageLoader.tsx`,
`components/ui/{Reveal,ContactPopoverButton,ScrollProvider}.tsx`, `utils/smoothScroll.ts`,
`contexts/ThemeContext.tsx`. All paths relative to `apps/web/src/`.

## Why this document exists

The first V2 pass was rejected with: *"it's almost the same as it was, just added the required
features."* The failure mode was **re-skinning instead of redesigning** — keeping a page's existing
structure, swapping tokens, and appending new sections — plus recurring scroll jank that repeated
"fixes" never cured because the root causes (wheel-hijacked scrolling stacked on full-viewport
rasters and heavy compositing) were never removed. Every rule below exists to prevent one of those
two failures. When executing a redesign phase: **rebuild the page's layout, hierarchy, states, and
motion from the content outward. If the diff reads as "old page + new classes", start over.**

## 1 · Identity

- **One accent: `primary`** (indigo — it is the logo's own color). Amber/`chart-3` is *data-viz and
  warning color only*, never a brand accent. A page that uses more than one accent hue is wrong.
- **Ink on paper.** Neutral `text`/`textSecondary` on `background`/`surface`, hairline `border`
  everywhere. Depth comes from hairlines and sparse large shadows
  (`shadow-[0_40px_80px_-40px_rgba(0,0,0,0.35)]` class), not glass.
- **Banned on product surfaces:** glass cards (`bg-*/80 + backdrop-blur`), gradient headline text as
  a default (one deliberate accent-word gradient max, using the two-layer selectable-base +
  `aria-hidden` overlay trick in `LandingPage.tsx`), ambient blurred glow spheres, decorative
  full-viewport raster images, cream/terracotta palettes.
- **Third-party brand marks come from Simple Icons (CC0), inlined as a `path` — never lucide.** The
  pinned lucide (0.294) predates X's rebrand and ships only the old Twitter bird, and its outline
  style reads as a UI icon sitting next to a solid brand mark rather than alongside one. Two paths
  don't justify a dependency: see `BRAND_ICONS` in `Footer.tsx`. Brand marks get **no circular or
  boxed enclosure** — bare glyph, `text-textSecondary` → `hover:text-text`, sized ~18px.
- **Backdrops are CSS, not images:** radial brand tint + grid fade, painted through tokens so both
  themes get them free:
  `background: radial-gradient(… color-mix(in oklch, var(--primary) 7%, transparent) …)` and grid
  lines from `color-mix(in oklch, var(--border) 60%, transparent)`. Copy the pattern from
  `LandingPage.tsx` / `LoginLayout.tsx`.
- **Signature visuals: prefer pure DOM for anything that has to *represent the product*.** The
  landing hero's macOS-Chrome faculty-dashboard mock (`ProductFrame`) is the model: real markup on
  real tokens, crisp at any DPI, zero bytes, theme-aware, *shows the actual product*. Use for
  "this is what you get."
  - **Corrected 2026-08-11, twice, same day** — record both misses so neither repeats. A vector
    "orbit" illustration (`AuthShowcase`, since deleted) was tried for the login split-panel and
    rejected outright ("the worst illustration") in favor of **restoring the original photograph**
    (`AuthVisual.tsx`, `/branding/auth-visual.webp` desktop + a separate mobile-only crop). Lesson:
    the pure-DOM-only rule is real for the *product* mock, but a **brand/mood visual on a secondary
    surface (auth) can legitimately be a photo** — don't over-apply the no-raster rule from §5's
    scroll-jank context (large images stacked with scroll-hijacking) to a static split-panel that
    never scrolls. The floating-stat-cards variant tried in between was *also* rejected (clutter,
    unrelated numbers reading as noise) — so the actual standing rule for this panel is "one
    deliberate photographic or product visual, not a fabricated dashboard of invented stats."
  - Route-specific images are never preloaded in the shared `index.html` (pollutes every other
    route's preload list) — inject a `<link rel="preload">` via `useEffect` in the page that owns
    the asset instead, mirroring `LoginPage.tsx`'s pattern (cleanup removes it on unmount). Filenames
    with spaces route through one `encodeURI()`'d constant shared by both the `<img src>` and the
    preload `href` so they can't drift out of sync.
  - Mobile and desktop may need **different crops of the same photo**, not one image stretched to
    fit both layouts — the mobile crop needs its focal point positioned for the *visible strip above
    a bottom sheet* (`object-top`, since a sheet at `max-h-[88vh]` covers most of the frame), which
    is a different composition than the desktop split-panel's full-height crop.

## 2 · Typography

| Role | Face | Tailwind | Notes |
|---|---|---|---|
| Brand wordmark ("ColabHub") | **Space Grotesk 700** (self-hosted, latin subset) | `font-brand` | Everywhere the wordmark appears — nav, sidebar, login, footer, onboarding, verify. Supersedes VD1's "wordmark = Geist" (owner decision 2026-08-11); Geist is deleted. |
| Headings (h1–h4 automatic) | Google Sans 400–700 variable | `font-heading` | Real weight range tops out at 700 — `font-extrabold/black` silently clamp; don't use them. |
| Body / UI | System stack | `font-sans` | Zero web-font bytes. Don't fake light weights (`font-light` renders unreliably on system stacks). |

- Display text gets `tracking-tight`, `leading-[1.05–1.1]`, and a wrap mode — a headline must never
  orphan a single word onto its own line; widen the max-width first, then pick the right mode.
- **`balance` vs `pretty` is not interchangeable (corrected 2026-08-11).** `[text-wrap:balance]`
  evens every line to roughly 50/50 — right for the hero's 2-line display type, wrong for section
  headers, where it turns a nearly-full single line into two half-empty ones. Section headers use
  **`[text-wrap:pretty]`**: lines stay greedily full and only pull back enough to kill the short
  last line, so any remainder lands at ~20–25%. The owner-stated target is *one line on laptop
  (≥1024px), a ~20–25% tail below that* — not an even split.
- **Wrapping is a width problem before it is a CSS problem.** `SectionHeader` gives the title a
  wider measure than its own sub (`max-w-4xl` wrapper, sub re-capped at `max-w-2xl`): at 36px the
  title needs the room to hold one line on a laptop, while body copy still wants ~65ch. If a sub
  still tails onto a second line at 1024px, **shorten the copy** — 1024px at `max-w-2xl` fits about
  77 characters on one line, which is a useful budget when writing section subs.
- Watch atomic inline-blocks in headlines: an `inline-block` accent span makes the position right
  after it a legal line-break even before punctuation — keep trailing punctuation *inside* the span.
- Eyebrow pattern above section titles: `text-xs font-semibold uppercase tracking-[0.18em]
  text-primary`.
- Fonts are **self-hosted woff2 + preload + `font-display: swap`, always**. Never a fonts.googleapis
  `<link>` (documented perf regression), never `optional` (strands routes on the fallback face).
- **One brand-lockup ratio everywhere the wordmark appears with its logo**: `h-6 w-6` logo +
  `text-2xl` wordmark (`PublicNav`'s pairing — landing nav, login's both breakpoints, dashboard
  `Sidebar`). Don't let a surface drift to its own size (login previously ran `h-7 w-7`/`text-xl`
  in one spot and `h-6 w-6`/`text-xl` in another — neither matched landing, and they didn't match
  each other). When the wordmark is a link (home), the adjacent `<img>` gets `alt=""` — a visible
  wordmark right next to it means the `<img>`'s own alt text would double the link's accessible name
  ("ColabHub ColabHub").

## 3 · Layout

- **Public pages share one rail:** `mx-auto w-full max-w-[1400px] px-5 sm:px-8 lg:px-12` (the `RAIL`
  constant, `utils/publicLayout.ts`). Nav brand sits on the left rail edge, links on the right; the
  hero frame and every section align to the same rails. Long-form reading (FAQ, legal body) narrows
  to `max-w-2xl/3xl` *inside* the rail.
- **One shared nav, `components/layout/PublicNav.tsx`, across every public page** — landing and
  legal both render it; don't let a page grow its own "back + print + share" bar instead (the legal
  pages' original top bar was replaced with this for exactly that reason). It scrolls away with the
  page (no `sticky`/`fixed` — a deliberate call: a persistent nav wasn't worth the layout cost on
  pages this short). `onSectionClick(id)` is host-supplied: on the landing page it scrolls in place
  (`scrollToId`); everywhere else it must `navigate('/#'+id)` and let `LandingPage`'s own mount
  effect (checks `location.hash`) finish the scroll once mounted — don't try to scroll a section
  that doesn't exist on the current page.
- **Split-panel auth layouts (login) are one alignment, not two.** A left column mixing left-aligned
  headings with center-aligned form controls reads as unfinished — pick one (centered, here) for the
  whole column. Don't add a secondary "back" affordance competing with the wordmark/footer for
  attention; one clear way back is enough.
- Section rhythm: `py-20 sm:py-28`, separated by `border-t border-border`, alternating
  `bg-surface/60` bands. Section header = eyebrow + H2 (`text-3xl sm:text-4xl font-bold
  tracking-tight`) + one-line sub, centered, `mb-12 sm:mb-16`.
- Radius scale is 8/10/14px (`rounded-sm/md/lg`) + `rounded-full` pills. Don't invent `rounded-2xl`
  surfaces.
- Cards: `border border-border bg-surface`, hover = border→`primary/30` + `-translate-y-0.5` + soft
  shadow. The cursor-tracking `SpotlightCard` is the upgrade for marketing grids — style mutation
  directly on the element, no React state, no springs.
- Grids may be bento (wide cards with small `aria-hidden select-none` motifs + compact cards — see
  the features section) — but numbering/size must encode something true about the content, not
  decorate it.

## 4 · Motion

- **Entrances:** IntersectionObserver + CSS transition, once, ≤16px rise, ~500ms `ease-out-quint`,
  30–80ms stagger — use `components/ui/Reveal.tsx`, not framer-motion, on scroll paths. Hero
  entrances use the `animate-fade-in-up` keyframes with `opacity-0` base +
  `motion-reduce:animate-none motion-reduce:opacity-100`.
- **Micro-interactions:** hover 150–250ms; pressables get `active:scale-[0.98]`; specify transition
  properties (`transition-[transform,border-color]`), never `transition-all` on hot paths.
- **Never:** animate keyboard-triggered actions; artificial delays (the old 400ms fade-before-
  `navigate()` is the canonical sin — navigation is instant); `ease-in` on UI; entrance from
  `scale(0)`.
- `prefers-reduced-motion` support is mandatory on every animation, transition, and programmatic
  scroll.

## 5 · Scroll (hard-won — do not relitigate casually)

- **Lenis is allowed only on paint-light pages.** History: removed 2026-08-10 because it amplified
  raster/compositing jank into unfixable scroll friction; reinstated 2026-08-11 *after* the heavy
  layers were deleted. If a page grows expensive paint again (large images, big blurs,
  mask+blend stacks), **fix the layers — never ship both.** Dashboard has its own instance in
  `AppLayout`; public routes get theirs from `ScrollProvider`.
- **Programmatic scrolls go through `utils/smoothScroll.ts` (`scrollToId`)** — it rides the
  registered Lenis instance, falls back to a cancellable rAF tween, and jumps instantly under
  reduced-motion or a hidden document. **Never raw `href="#id"`** (pushes hash history, native
  jump) **and never native `behavior:'smooth'`** — Chrome silently disables scripted smooth
  scrolling under several OS/browser settings; we observed it as a complete no-op.
- Sections own their offset via `scroll-mt-*`. Route changes reset to top in `ScrollProvider`
  (skip when a hash is present).

## 6 · Theming

- Both themes are a **per-phase acceptance criterion** for every themed surface. Everything is
  painted through tokens; arbitrary colors use the `color-mix(in oklch, var(--token) N%,
  transparent)` inline-style pattern so dark mode is automatic. Fixed hex is allowed only for
  real-world artifacts (macOS traffic lights) and neutral black shadows.
- **Two fully isolated theme preferences, never shared** (`ThemeContext.tsx`, 2026-08-11 product
  decision): the **public zone** (landing, login, auth-callback, legal, verify —
  `PublicRouteThemeGuard.tsx`'s `PUBLIC_THEME_PATHS`) defaults to **dark**, own toggle, own
  localStorage key (`STORAGE_KEYS.PUBLIC_THEME`); the **dashboard** keeps its own separate
  preference (`STORAGE_KEYS.THEME`), defaulting to system preference as before. Toggling one must
  never write the other's key — that's the whole point. The only route still hard-forced to light
  regardless of either preference is the token-based institute-onboarding flow
  (`useForceLightMode(true)` in `InstituteOnboardingPage.tsx`), which predates and is unrelated to
  this zone system.
- The zone list lives in **three** places that must stay in sync: `PublicRouteThemeGuard.tsx`
  (`PUBLIC_THEME_PATHS`), `index.html`'s FOUC script (`isPublicThemePath`), and implicitly
  `ThemeContext.tsx`'s `publicRouteActive` consumer logic.
- **Gotcha, hard-won:** a `useEffect` that runs once on mount cannot branch on a *sibling* effect's
  state update from the same commit — that update resolves in a later render, so the mount effect's
  closure always sees the pre-update value regardless of DOM/declaration order. This bit
  `ThemeContext`'s app-mode fallback (it tried to skip system-preference resolution when the public
  zone was active, using `publicRouteActive`, which is always still `false` in that same-commit
  closure — silently polluting the dashboard's stored preference with the public zone's resolved
  class). Fix: don't read cross-effect state for a mount-time decision; call `matchMedia` directly
  instead of trusting `documentElement.classList`. If two independent pieces of derived state need
  to agree at mount, compute both from primary sources (localStorage/matchMedia), never from one
  reading the other's effect output.

## 7 · Content & states

- Copy states what the product does, plainly — no invented stats, no testimonials that don't exist,
  no capability that isn't built. British "enrol"/"programme" per existing product copy.
- **CTA labels name the commitment, not a flow that doesn't exist.** The pricing CTAs read
  "Start a pilot" / "Enrol your institution" — both true of what the buyer is agreeing to, and both
  honest about a button that copies an email, because the popover says so in one line. "Book a demo"
  was explicitly rejected for this surface: there is no scheduling flow (M2/M6 are `TODO`), and a
  demo label on a clipboard copy is a broken promise on the highest-intent click on the page.
- **Landing copy runs problem → solution → capability → price → objection.** The public page sells
  to institutional decision-makers (deans, HODs, coordinators, administrators), not students: lead
  each capability with its institutional consequence ("so you can see exactly where any project
  stands"), and keep agitation to restatements of how the work runs without a system — never a
  statistic, since there is no customer data to support one.
- **Pricing: tiers that ship the same product state the feature set once.** Standard and Institution
  differ only by seats, so the shared list lives below both cards ("Every plan includes") instead of
  being duplicated inside each — two identical bullet lists read as a bug and cost a pointless
  comparison. Badges must be defensible: "Institution-wide" describes the tier, "Popular"/
  "Recommended" would be an unevidenced claim.
- Every page designs its empty/loading/error states (VD2). Skeletons must mirror the real layout
  they precede (`LegalPageSkeleton` after the rework is the example — the old one mimicked a layout
  that no longer existed).
- Confirmations anchor to their trigger (popover, `ContactPopoverButton`/`TierCta`), not corner
  toasts (VD9), and **dismiss themselves** — 1s for a bare acknowledgement ("Email copied"), 1.5s
  when there's a next step to read. Keep the success copy to a glance; anything longer is gone
  before it can be read. Both share `hooks/ui/useCopyEmailPopover.ts`.
- **Clipboard-confirmation gotcha (cost a real bug, 2026-08-11):** arm the dismiss timer when the
  popover opens, **never inside the `clipboard.writeText` success handler**. `writeText` can reject
  *or hang indefinitely* when the document isn't focused, and since the optimistic "copied" message
  renders immediately, a timer that only exists on the resolve path leaves the confirmation stuck on
  screen forever. A *confirmed* failure then cancels the timer and shows the address — the one state
  that must stay readable.
- **Loaders don't narrate.** `SRMPageLoader`'s old "Initializing Portal" / "Securing connection..."
  copy announced what the spinner already showed — cut it. A loading state's job is to look
  deliberate while it waits, not explain itself; the mark + one ring is the whole message.

## 8 · Verification protocol (what "verified" means)

1. `pnpm --filter web build:check` green (real tsc), zero new build warnings.
2. **Look at every touched route live on port 5173** — code-reading is not verification. If any
   `apps/api` file changed, prompt the user to commit to Render first (CLAUDE.md).
3. **390 / 768 / 1024 / 1440 + both themes**, via the committed harness at
   **`apps/web/public/__viewport.html`** (`?path=/&w=390,768,1024,1440&h=1500`). It renders the app
   in same-origin iframes at those true widths — media queries resolve against each iframe's own
   viewport, so it is a valid Tailwind-breakpoint check — then scales the whole row with a CSS
   transform so every breakpoint fits one screenshot. Being same-origin, it also lets you reach into
   `iframe.contentDocument` to scroll each frame to a section or measure rendered line counts
   (`height / lineHeight`), which is how header wrapping is checked per width.
   - **Do not delete it after use.** Earlier phases created and deleted a throwaway harness every
     time; it is now committed and guarded to `localhost`/`127.0.0.1` so it renders nothing if it
     ever reaches production.
   - `resize_window` is a **known no-op** in this environment — the automated tab is rendered on a
     fixed offscreen surface, so `innerWidth` stays pinned (1536px) and `sm` always matches. The
     harness is the substitute, not a fallback.
   - Still check `scrollWidth − innerWidth ≤ 0` per frame, open the mobile menu, and toggle dark via
     the real UI control.
4. **Hidden-tab gotcha:** Chrome suspends rAF, native smooth scrolling, *and* CSS
   transition/animation progress in background tabs — an automated tab mid-verification is usually
   hidden (`document.visibilityState === 'hidden'` even while screenshots render). Inject
   `* { transition-duration:0s!important; animation-duration:0s!important;
   animation-delay:0s!important }` before screenshots of entrance states, and verify scroll
   *end-positions* via JS, not eased motion.
   - **Assert on state, not on DOM presence.** A Radix popover set to `open=false` keeps its
     `[data-radix-popper-content-wrapper]` node mounted in a hidden tab because the exit transition
     never completes without rAF — which reads exactly like "the auto-dismiss is broken." Check
     `aria-expanded` on the trigger or `data-state` on the content instead. (This masqueraded as a
     bug for several rounds on 2026-08-11.)
   - `setTimeout` is throttled to ~1s granularity in a hidden tab, so a 1000ms timer may not be
     observably distinguishable from a 1500ms one — poll and report elapsed times rather than
     asserting an exact delay.
   - Script-driven `.click()` has no user activation, so `clipboard.writeText` rejects — that
     exercises the *failure* path. Use a real `computer` click to test the success path.
5. Self-critique against §1's banned list and the reference implementation before declaring done —
   "builds green and looks similar to before" is the documented failure mode, not success.

## 9 · Rolling this look outward (the app-wide design system)

This guide + the tokens in `index.css`/`tailwind.config.js` **are** the central design system. The
role-page phases (V3–V8) and institute-admin/monetization UI (M2–M6) must adopt: `font-brand`
wordmark, primary-only accent, hairline-card language, Reveal-based motion, popover confirmations,
and the states/verification bars above — replacing any Signal-era glass/amber styling they touch.
Record any deliberate deviation in the phase's status-file evidence with a reason.
