# Signal — ColabHub visual design system

**Source:** Claude Design project `1c99aa17-cdfa-49c1-a7c0-60b79b6d8f35` ("ColabHub Visual
Identity Exploration"), direction **Signal** (of Signal/Charter/Vector explored, Charter and
Vector dropped after Turn 3). This file is the frozen, implementation-ready snapshot — the
Claude Design project may keep evolving, but `apps/web` implementation follows *this file*,
updated deliberately when a change is adopted, not by re-browsing the live project.

This is a **restyle layer only**. No page's features, sub-tabs, forms, or content structure
change because of this document — see [DESIGN_REFRESH_PLAN.md](../plan/DESIGN_REFRESH_PLAN.md)
for what stays untouched per page.

> **2026-08-11 — partially superseded by
> [`FRONTEND_DESIGN_GUIDE.md`](FRONTEND_DESIGN_GUIDE.md).** That guide is now canonical for
> typography, accent usage (single `primary` indigo — amber/`chart-3` demoted to data-viz/warning
> duty), motion, scroll behavior, glass/gradient bans, theming, and verification. This file
> remains the source for the OKLCH token *values* and any component pattern the guide doesn't
> address. Where the two conflict, the guide wins.

## Fonts

~~superseded by VD1, 2026-08-10~~ (`PREMIUM_UX_PLAN.md`) — body is now a pure system-font stack,
headings are self-hosted **Google Sans**, the wordmark is unified on **Geist** everywhere. Kept
below for history; do not implement against it.

- ~~Display / heading / body: **Manrope** (400/500/600/700/800)~~
- Mono / data / labels: **JetBrains Mono** (400/500/600)
- ~~Both via Google Fonts (`display=swap`).~~

## Color tokens (OKLCH)

Light:
```
bg:            oklch(98.5% 0.004 250)
surface:       oklch(100% 0 0)
surfaceAlt:    oklch(96% 0.006 250)
border:        oklch(89% 0.008 250)
text:          oklch(18% 0.02 260)
muted:         oklch(48% 0.015 260)
primary:       oklch(51% 0.19 262)      primaryFg:      oklch(99% 0 0)
secondary:     oklch(58% 0.13 165)      secondaryFg:    oklch(99% 0 0)
destructive:   oklch(55% 0.19 25)       destructiveFg:  oklch(99% 0 0)
primaryTint:   oklch(93% 0.03 262)
secondaryTint: oklch(92% 0.03 165)
```

Dark:
```
bg:      oklch(16% 0.012 260)   surface: oklch(21% 0.014 260)   border: oklch(30% 0.02 260)
text:    oklch(95% 0.006 260)   muted:   oklch(65% 0.02 260)
primary: oklch(68% 0.17 262)    secondary: oklch(68% 0.13 165)  destructive: oklch(68% 0.18 25)
```

`destructive`/`success`/`warning`/`info` follow the existing semantic-token pattern already in
`apps/web/tailwind.config.js` — reuse that structure, replace the values.

**Per-page nav accent set** — small, fixed hue palette, one hue per top-level nav concept, reused
across roles (e.g. "Meetings" is the same hue for student/faculty/coordinator). Only the *active*
nav item is tinted; inactive items stay `muted`/slate. Confirmed from the mockups: Application
Phase = `oklch(55% 0.18 300)` (purple). The remaining hues should be drawn from the sphere-cluster
palette already established (`oklch(51% 0.19 262)` blue, `oklch(65% 0.15 75)` gold) plus the
existing-but-unused `chart-1`..`chart-5` tokens in `tailwind.config.js` extended as needed — final
mapping is a D1 task, not decided here.

## Type scale

| Label | Size/Weight | Line-height |
|---|---|---|
| Display | 44/800 | 1.05 |
| H1 | 30/700 | 1.15 |
| H2 | 22/700 | 1.25 |
| H3 | 17/600 | 1.3 |
| Body | 14/500 | 1.5 |
| Small label | 12/500 | 1.4 |
| Mono / data | 11/500 (JetBrains Mono) | 1.4 |

## Spacing & radius

Spacing scale (px): 4, 8, 12, 16, 24, 32, 48, 64.
Radius: `sm 8px / md 10px / lg 14px`.

## Motion

- Entrance: `fadeInUp` — `translateY(14px)→0`, `opacity 0→1`, `cubic-bezier(0.16,1,0.3,1)`,
  staggered ~0.08s per element. This is the same easing family already in
  `apps/web/tailwind.config.js` (`out-expo`/`out-quart`/`out-quint`) — reuse, don't reinvent.
- Hover: buttons `translateY(-2px)` + shadow; cards `translateY(-3px)` + shadow + border-color
  shift to `primary`. `transition: 0.2s ease`.
- Sidebar active-indicator: spring transition, ~400 stiffness / 30 damping. Applies **only** to
  actual clickable nav routes — never to static elements (institution name/tag, section labels
  like "NAVIGATION").
- Budget is **adaptive**, per the earlier locked decision: moderate/tasteful on chrome and
  marketing surfaces (landing, empty states); minimal-functional on dense data screens (tables,
  grading, forms) — never fight legibility for flourish.

## Sidebar / shell chrome (the D1 payoff — fixes every page's chrome at once)

Two-layer depth model, not two adjacent panels:
- **Bottom layer — shared backdrop**, spans the *entire* shell (behind nav and content alike, no
  clipping rectangle): a 3-sphere blurred cluster (`oklch(55% 0.18 300 / 0.35)`,
  `oklch(51% 0.19 262 / 0.30)`, `oklch(65% 0.15 75 / 0.25)`) clustered toward the nav side with a
  natural circular silhouette (no hard clip), fading into the rest of the backdrop as plain white
  with `backdrop-filter: blur(40px) saturate(160%)` over `oklch(100% 0 0 / 0.5)`, plus a subtle
  grain/noise texture (SVG `feTurbulence`, ~0.035 opacity, `mix-blend-mode: multiply`) so the
  white reads as soft grain, not flat.
- Nav items sit **directly on this backdrop** — no separate sidebar panel/background of their own.
- **Top layer — the only fully opaque surface**: main content in a floating, rounded
  (`radius lg`) card, `background: surface`, `box-shadow: 0 8px 24px oklch(0% 0 0 / 0.08)`,
  inset with margin on top/right/bottom (backdrop peeks through the gutter) — flush on the left
  against the nav column, since there's no seam to hide there once nav has no panel of its own.
- Active nav item: icon + label tinted with its per-page accent color (see above) on a ~12%-opacity
  tint background; inactive items: `muted` icon/label, no tint.

## Landing & login imagery — reuse existing assets, do not regenerate

Overrides the earlier Claude Design exploration (which invented its own seal/sphere hero
illustration and abstract background art): **keep your existing images**, only update their
palette/treatment to match Signal.
- Landing hero: existing top illustration asset (referred to in conversation as "7063") stays,
  recolored to the Signal palette.
- Landing lower section: existing background art asset stays, recolored to the Signal palette.
- Login (web): existing split-screen illustration, `apps/web/.../auth-visual.webp` (already
  confirmed present and reused in the Claude Design mockups), kept as-is or repaletted — no
  neumorphism on the form side (dropped per earlier design-review decision).
- Login (mobile): **currently has no illustration at all** — open item for D2, needs a creative
  solution consistent with the desktop illustration's spirit/palette, not a copy-paste of the
  desktop asset.

## Naming

- Top-level nav labels for the application/browse flow are already "Application"/"Applications" in
  the real app (confirmed from live screenshots) — no change needed there.
- The **sub-tab literally labeled "Marketplace"** inside the Application Phase page is the actual
  target of the earlier "don't use the word Marketplace" instruction — still needs a replacement
  label (candidates: "Browse Projects", "Open Projects" — not yet decided, resolve in D3).
- General rule: every nav item and section label should read clearly to a first-time student —
  no internal/dev terminology surfacing in copy.

## Component patterns (from the Turn 1/4 foundations + full-scale mockups)

- **Buttons:** primary (filled), secondary (filled, secondary color), outline, ghost, destructive.
  `radius md`, weight 600–700.
- **Badges/pills:** status (pending/active/overdue etc.), tag chips (department, skill) — `radius
  20px` (full pill), mono font, `surfaceAlt` background by default, semantic-color background for
  status.
- **Cards:** project/applicant cards — `radius lg`, `border`, `surface` background, hover lifts
  `-3px` with shadow and border→primary.
- **Tables:** header row on `surfaceAlt`, mono uppercase small-label column headers, zebra optional
  via `surfaceAlt` on alternating rows.
- **Modal:** `surfaceAlt` backdrop wrapper, `surface` panel, `radius lg`, shadow.
- **Popover / floating panel** (dropdowns, notification popover — D7.0): needs to read as clearly
  "floating above" the page, more than a static card sitting in the layout — a stronger elevation
  than the base card shadow: `box-shadow: 0 20px 40px -8px oklch(0% 0 0 / 0.18), 0 8px 16px -4px
  oklch(0% 0 0 / 0.12)`. Header is a single `surface` background (not `surfaceAlt` — that reads as
  an extra nested layer) with a `border-b border-border` separator, not a filled block. Footer
  actions are plain centered/right-aligned text links, not a bordered button-in-a-box (avoids the
  "card inside a card" look). Anchor with a small caret pointing back at the trigger element when
  the panel doesn't sit flush against it.
- **Type scale (R26)** — one hierarchy, used everywhere, page-content headings must never exceed
  the level above them:
  - Page title (`PageHeader`'s `<h1>`): `text-3xl font-bold`, `text-text`.
  - Section/card heading: `text-lg font-semibold`, `text-text`.
  - Sub-heading (inside a card/section): `text-base font-medium`, `text-text`.
  - Body/meta text: `text-sm`, `text-textSecondary` for secondary/meta, `text-text` for primary
    body copy.
- **Empty state:** icon in a tinted circle (`primaryTint` bg, `primary` icon), heading, muted
  subtext, one CTA button.
- **Stepper (multi-step forms/wizards):** numbered circles (filled `primary` = done, outlined =
  upcoming), connecting line, `radius md` step content panel.
- **Rule builder (admin config, e.g. eligibility rules):** `IF <field> <op> <value> THEN <action>`
  chip row on `surfaceAlt`, dashed-border "+ Add rule" affordance.
- **Toggle switches:** pill track, `primary` when on, `border`-colored when off.

## What this system does NOT cover

Real page content, sub-tabs, filters, quota logic, accept/reject actions, notification bell,
feedback button, institution tag, profile/settings, sign-out — none of this came from Claude
Design. It's implemented directly against the real pages using the tokens/patterns above. See
`DESIGN_REFRESH_PLAN.md` for the full page inventory and per-phase scope.
