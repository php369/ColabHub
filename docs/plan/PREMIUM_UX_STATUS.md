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
| V0 | Typography + token finalization | DONE | 2026-08-10 | |
| V1 | Shared chrome | TODO | | |
| V2 | Public surfaces | TODO | | |
| V3 | Institute onboarding + DNS verification + frozen-dashboard screens | TODO | | |
| V4 | Student pages | TODO | | |
| V5 | Faculty/Coordinator pages | TODO | | |
| V6 | Admin + Institute-admin pages | TODO | | |
| V7 | View-only pages | TODO | | |
| V8 | Shared surfaces (Profile+Settings merge, Notifications, etc.) | TODO | | |
| V9 | Navigation-transition audit and polish | TODO | | |
| V10 | Cross-cutting QA pass | TODO | | |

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

**Not yet committed** — per this repo's convention (see `MONETIZATION_STATUS.md`'s M0/M1 entries),
commit this phase's diff, then a short follow-up commit records the hash in the table above. No
`apps/api` file changed, so `CLAUDE.md`'s commit-before-visual-verification rule didn't apply here.

**User feedback (2026-08-10), flagged for V2, not fixed here:** on visual review, the landing page's
system-font body text (VD1 — zero web-font bytes) reads as needing improvement, size/hierarchy in
particular. Not treated as a V0 defect — V0 owns the token/font-wiring layer only, not per-page
type scale or layout, and the landing page's actual redesign (hero, features, pricing, footer) is
V2's job. Revisit the landing page's body-text sizing/hierarchy as part of that pass.
