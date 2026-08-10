# ColabHub Frontend Design Guide

**Created:** 2026-08-11 · **Status: canonical.** Read this in full **before executing any
`MONETIZATION_PLAN.md` (M\*) or `PREMIUM_UX_PLAN.md` (V\*) phase that touches frontend code**, and
before any other frontend work that changes look, layout, motion, or scroll behavior. Where this
guide conflicts with `SIGNAL_DESIGN_SYSTEM.md`, this guide wins (that doc keeps token *values*;
this one owns usage, typography, motion, scroll, and verification).

**Reference implementation** (approved by the owner 2026-08-11 — match its quality bar, patterns,
and restraint): the public surfaces — `pages/public/LandingPage.tsx`,
`components/layout/Footer.tsx`, `pages/legal/LegalPageLayout.tsx` (+ `LegalPageSkeleton.tsx`),
`pages/legal/VerifyDocumentPage.tsx`, `pages/auth/LoginPage.tsx`, `components/auth/LoginLayout.tsx`,
`components/ui/{Reveal,ContactPopoverButton,ScrollProvider}.tsx`, `utils/smoothScroll.ts`.
All paths relative to `apps/web/src/`.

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
- **Backdrops are CSS, not images:** radial brand tint + grid fade, painted through tokens so both
  themes get them free:
  `background: radial-gradient(… color-mix(in oklch, var(--primary) 7%, transparent) …)` and grid
  lines from `color-mix(in oklch, var(--border) 60%, transparent)`. Copy the pattern from
  `LandingPage.tsx` / `LoginLayout.tsx`.
- **Signature visuals are pure DOM.** The landing hero's macOS-Chrome faculty-dashboard mock
  (`ProductFrame`) is the model: real markup on real tokens — crisp at any DPI, zero bytes, theme-
  aware, and it *shows the actual product*. Never a screenshot or stock render.

## 2 · Typography

| Role | Face | Tailwind | Notes |
|---|---|---|---|
| Brand wordmark ("ColabHub") | **Space Grotesk 700** (self-hosted, latin subset) | `font-brand` | Everywhere the wordmark appears — nav, sidebar, login, footer, onboarding, verify. Supersedes VD1's "wordmark = Geist" (owner decision 2026-08-11); Geist is deleted. |
| Headings (h1–h4 automatic) | Google Sans 400–700 variable | `font-heading` | Real weight range tops out at 700 — `font-extrabold/black` silently clamp; don't use them. |
| Body / UI | System stack | `font-sans` | Zero web-font bytes. Don't fake light weights (`font-light` renders unreliably on system stacks). |

- Display text gets `tracking-tight`, `leading-[1.05–1.1]`, and **`[text-wrap:balance]`** — a
  headline must never orphan a single word onto its own line; widen the max-width or balance it.
- Watch atomic inline-blocks in headlines: an `inline-block` accent span makes the position right
  after it a legal line-break even before punctuation — keep trailing punctuation *inside* the span.
- Eyebrow pattern above section titles: `text-xs font-semibold uppercase tracking-[0.18em]
  text-primary`.
- Fonts are **self-hosted woff2 + preload + `font-display: swap`, always**. Never a fonts.googleapis
  `<link>` (documented perf regression), never `optional` (strands routes on the fallback face).

## 3 · Layout

- **Public pages share one rail:** `mx-auto w-full max-w-[1400px] px-5 sm:px-8 lg:px-12` (the `RAIL`
  constant in `LandingPage.tsx`). Nav brand sits on the left rail edge, links on the right; the hero
  frame and every section align to the same rails. Long-form reading (FAQ, legal body) narrows to
  `max-w-2xl/3xl` *inside* the rail.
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
- Public routes are theme-aware with the toggle in the landing nav; **only `/login` and
  `/auth/callback` remain force-light** (photo split + Google button). The force-light list lives in
  *two* places that must stay in sync: `PublicRouteThemeGuard.tsx` and `index.html`'s FOUC script.

## 7 · Content & states

- Copy states what the product does, plainly — no invented stats, no testimonials that don't exist,
  CTA labels match behavior (a button that only copies an email says "Talk to us", not
  "Get Started"). British "enrol" per existing product copy.
- Every page designs its empty/loading/error states (VD2). Skeletons must mirror the real layout
  they precede (`LegalPageSkeleton` after the rework is the example — the old one mimicked a layout
  that no longer existed).
- Confirmations anchor to their trigger (popover, `ContactPopoverButton`/`TierCta`), not corner
  toasts (VD9).

## 8 · Verification protocol (what "verified" means)

1. `pnpm --filter web build:check` green (real tsc), zero new build warnings.
2. **Look at every touched route live on port 5173** — code-reading is not verification. If any
   `apps/api` file changed, prompt the user to commit to Render first (CLAUDE.md).
3. **375 / 768 / 1280 + both themes.** When window resizing is unavailable (this session's
   `resize_window` is a known no-op), drop a temporary `apps/web/public/responsive-check.html` with
   same-origin iframes at 375/768 — media queries resolve against the iframe viewport, so this is a
   valid Tailwind-breakpoint check. **Delete the harness before committing.** Check
   `scrollWidth − innerWidth ≤ 0` per frame (no horizontal overflow), open the mobile menu, and
   toggle dark via the real UI control.
4. **Hidden-tab gotcha:** Chrome suspends rAF, native smooth scrolling, *and* CSS
   transition/animation progress in background tabs — an automated tab mid-verification is usually
   hidden. Inject `* { transition-duration:0s!important; animation-duration:0s!important;
   animation-delay:0s!important }` before screenshots of entrance states, and verify scroll
   *end-positions* via JS, not eased motion.
5. Self-critique against §1's banned list and the reference implementation before declaring done —
   "builds green and looks similar to before" is the documented failure mode, not success.

## 9 · Rolling this look outward (the app-wide design system)

This guide + the tokens in `index.css`/`tailwind.config.js` **are** the central design system. The
role-page phases (V3–V8) and institute-admin/monetization UI (M2–M6) must adopt: `font-brand`
wordmark, primary-only accent, hairline-card language, Reveal-based motion, popover confirmations,
and the states/verification bars above — replacing any Signal-era glass/amber styling they touch.
Record any deliberate deviation in the phase's status-file evidence with a reason.
