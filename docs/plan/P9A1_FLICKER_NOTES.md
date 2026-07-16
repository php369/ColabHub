# P9A.1 — Loading-flicker root-cause note (O4)

**Created:** 2026-07-16 · **Parent:** [P9A_PLAN.md](P9A_PLAN.md) § 9A.1 · Companion to the
9A.1 evidence block in [PHASE_STATUS.md](PHASE_STATUS.md).

Owner directive O4: loading glitches must be root-caused, not papered over — every navigation
gets exactly **one** loading transition. This note catalogues the actual glitch classes found by
reading the render/fetch paths (Control Panel first, then the shared shell), names the fix
pattern for each, and records which instances 9A.1 fixed as the reference implementation.
**9A.6/9A.7 sweeps must apply these patterns to every route they touch and re-verify against
this list.**

## Glitch classes, root causes, fix patterns

### Class 1 — Refetch-into-empty on every mount *(the dominant Control Panel cause)*
**Symptom:** page renders with empty data (zero-count stat cards, empty tables) or a spinner,
then content pops in a beat later — on *every* visit, including returning to a tab seen seconds
ago.
**Root cause:** the `useEffect`-fetch pattern (`useState([])` + `fetch on mount` + `loading`
reset). React Router remounts the sub-page component on every route change, so all local state
restarts from empty and the fetch reruns from scratch. `ControlPanelHome` was the worst case: it
had **no loading gate at all** — `ControlPanelLanding` rendered with `windows = []` (showing
"0 active windows"), then re-rendered with real counts, and `GradeReleaseSection` appeared
mid-frame when the tracks fetch landed (layout shift).
**Fix pattern:** cache-backed `useQuery` with a registry key (`src/lib/queryKeys.ts`) and a
per-domain `staleTime` (`staleTimes.config` for admin config, `.standard` for live lists).
Delete the fetch-on-mount effects entirely — the query fetches itself, and any component
mounting within staleTime renders **instantly from cache** with `isLoading === false`. Gate
first-ever loads (no cached data) on `isLoading` with a content-shaped skeleton, never
`isFetching` (which would re-flash on background refetches).
**Fixed in 9A.1:** `useTermTracks` and `useWindowManagement` rewritten on `useQuery`;
fetch-on-mount effects deleted from all 7 consumers (`ControlPanelHome`, `ManageWindowsPage`,
`SemesterPlanWizardPage`, `IndividualWindowWizardPage`, `PanelsPage`, `ExportsPage`,
`AnalyticsPage`); `ControlPanelHome` got a shaped skeleton for the first-ever load. Result:
Control Panel tab switches render cached content immediately — one loading transition total,
and only on the first visit of a session.

### Class 2 — Blank-frame `return null` while loading
**Symptom:** navigating to the dashboard shows an empty canvas for the fetch duration, then the
whole page appears at once.
**Root cause:** `DashboardPage` returned `null` during its fetch with a comment claiming "parent
Suspense handles the skeleton" — but `DashboardPage` is *not* lazy-loaded, so no Suspense
fallback ever covered it; the route transition animated in an empty `motion.div`.
**Fix pattern:** render the content-shaped skeleton (`DashboardPageSkeleton`) during
`isLoading`; with the query cached, revisits skip it entirely.
**Fixed in 9A.1:** `DashboardPage` (also migrated to the shared
`useDashboardData`/`queryKeys.dashboard.data()` query, which `useStudentTrackData` now shares —
one network call feeds both surfaces).

### Class 3 — Two different loading states per lazy-route navigation
**Symptom:** first navigation to a lazy route flashes the dashboard-shaped `PageLoader`
skeleton (Suspense fallback), which is then replaced by the page's own, differently-shaped
spinner/empty render — two visually distinct "loading" paints per navigation.
**Root cause:** `AppLayout` has a single `<Suspense fallback={<PageLoader />}>` for all routed
children, and `PageLoader` = `DashboardPageSkeleton` regardless of destination; the mounted page
then starts its own fetch (class 1) producing the second loading state.
**Fix pattern:** the second state dies with class 1 (cached queries). The first state remains
only on the first-ever chunk load per session (subsequent visits have the chunk). Sweeps
(9A.6/9A.7) should give heavy routes their own shaped skeletons where the mismatch is jarring;
a per-route fallback shape is a sweep concern, not a foundation concern.
**Status:** second paint eliminated on Control Panel + dashboard + notifications surfaces in
9A.1; per-route fallback shaping deferred to the sweeps by design.

### Class 4 — Full-page transition replay on intra-section navigation
**Symptom:** moving between Control Panel sub-pages replays the whole-page exit+enter motion
(including static chrome like breadcrumbs), which reads as a "double render" when the incoming
page then pops its data (class 1).
**Root cause:** `AppLayout` wraps children in `AnimatePresence mode="wait"` keyed by the **full**
`location.pathname` — every sub-route change is a full unmount/exit-animation/enter-animation
cycle.
**Decision:** keep the transition (it is deliberate motion, consistent with the owner's stated
taste — O1's liquid-glass indicator); kill the data pop *inside* it, which class 1's fix does —
the incoming page now animates in fully rendered from cache. If 9A.7 still judges the replay
heavy on Control Panel tab-like navigation, the escape hatch is scoping the motion key to the
top-level section (e.g. first two path segments) — a one-line change in `AppLayout`, deferred
until the sweep can judge it against real content.

### Class 5 — Auth-gate full-tree unmount *(verified NOT a navigation-time cause)*
`App.tsx` returns `<SRMPageLoader />` while `isCheckingAuth` is true, unmounting the entire
tree. Traced: `checkAuth()` runs once on app mount only — this affects initial load/hard refresh
(where a branded loader is correct), not route navigations. **Constraint for 9A.2:** the session
consolidation must keep background token refresh from ever toggling `isCheckingAuth` (or any
equivalent gate), or every silent refresh would unmount the app — this is exactly the class of
regression O3's fix could introduce if not watched.

### Class 6 — Duplicate loading flags disagreeing
**Symptom:** an extra flash when one of two overlapping loading flags resets before the other.
**Root cause:** pages layering local `isInitialLoad` state on top of a hook's `loading` flag
(`ManageWindowsPage` gated on `isInitialLoad || windowsLoading`) — two sources of truth for one
fact.
**Fix pattern:** the query's `isLoading` is the only loading source of truth; local mirrors
deleted.
**Fixed in 9A.1:** `ManageWindowsPage` (`isInitialLoad` state deleted; gate is now
`windowsLoading || tracksLoading`).

## Other suspects run down

- **`useUserRefresh` (5-min interval in `AppLayout`):** re-renders the layout when the user doc
  changes; not implicated in per-navigation flicker (interval is far longer than any
  navigation). Session-refresh unification in 9A.2 owns any residual interaction.
- **Query invalidation refetches:** with `staleTime` + `isLoading`-only gates, background
  refetches after mutations update content in place with no loading UI — verified this is how
  the migrated window CRUD behaves (mutation → invalidate → silent refetch).

## Checklist the 9A.6/9A.7 sweeps apply per route

1. Data via `useQuery` + registry key + domain staleTime; zero fetch-on-mount effects.
2. Loading UI only on `isLoading` (never `isFetching`), shaped like the content it replaces.
3. Filter/pagination changes use `placeholderData: keepPreviousData` instead of unmounting the
   list (no empty-flash between filter states).
4. One source of truth per loading fact — no local `isInitialLoad` mirrors.
5. Mutations invalidate registry keys (or use the optimistic helper); never manual refetch
   chains.
6. After the sweep, navigate to the route twice: the second visit must render with **zero**
   loading UI, and the first must show exactly one loading state.
