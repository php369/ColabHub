import { createContext, useContext } from 'react';
import { useLocation, type Location } from 'react-router-dom';

/**
 * Freezes `location` for whichever page instance is currently animating
 * inside AppLayout's AnimatePresence (D7.0 item 5 — the "breadcrumb/content
 * renders twice" bug). React Router's real useLocation() reads live context:
 * while a page is exiting (still mounted, mid animate-out, per Framer
 * Motion's popLayout), it keeps re-rendering — and a plain useLocation()
 * call inside it picks up the *new* location the moment navigation happens,
 * not the location it was actually showing. Any page with its own nested
 * <Routes>/breadcrumb driven by location (ControlPanel, TermPlan) then
 * matches the new route too, rendering the same content as the incoming
 * page — the reported "everything renders twice" symptom, not a timing
 * flicker. AppLayout provides this per keyed transition instance so it
 * stays pinned to whatever route that instance was mounted for.
 */
const RouteTransitionContext = createContext<Location | null>(null);

export function RouteTransitionProvider({ location, children }: { location: Location; children: React.ReactNode }) {
  return (
    <RouteTransitionContext.Provider value={location}>
      {children}
    </RouteTransitionContext.Provider>
  );
}

/**
 * Use inside AppLayout's tree instead of react-router-dom's useLocation() for
 * any page that drives its own nested <Routes> or location-based breadcrumb —
 * falls back to the live hook outside that tree (e.g. in tests).
 *
 * `isValidBase` guards a real edge case: a frozen location can, under rapid
 * back-to-back navigation, be captured from *before* this page's own base
 * path was even reached (e.g. still "/dashboard" on the way into
 * "/dashboard/control"). Passing that stale value to a nested `<Routes
 * location>` throws ("pathname must begin with the portion... matched by
 * all parent routes") instead of just rendering wrong — worse than the
 * duplicate-content bug this exists to fix. When the frozen value doesn't
 * pass the check, fall back to the live location for that render instead.
 */
export function useRouteTransitionLocation(isValidBase?: (pathname: string) => boolean): Location {
  const frozen = useContext(RouteTransitionContext);
  const live = useLocation();
  if (frozen && (!isValidBase || isValidBase(frozen.pathname))) return frozen;
  return live;
}
