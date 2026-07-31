import { createContext, useContext, useState, type ReactNode } from 'react';

export interface NavItemPosition {
  top: number;
  left: number;
  width: number;
  height: number;
}

type PositionMap = Record<string, NavItemPosition>;

interface NavItemPositionsContextValue {
  positions: PositionMap;
  setPositions: (positions: PositionMap) => void;
}

const NavItemPositionsContext = createContext<NavItemPositionsContextValue>({
  positions: {},
  setPositions: () => {},
});

/**
 * Lets the desktop `<Sidebar>` (which owns the real nav item DOM elements)
 * publish each item's measured viewport position, keyed by that item's own
 * accent color, for `<ShellBackdrop>` (rendered as `Sidebar`'s sibling in
 * `AppLayout`, not a descendant) to consume — D7.0 item 8: the sphere
 * cluster previously used a hardcoded 3-slot coordinate list with no
 * relationship to actual nav layout, so a sphere could render behind the
 * wrong page's row. Both `AppLayout`'s root (`ShellBackdrop`'s positioning
 * parent) and `Sidebar`'s `<aside>` are viewport-anchored at (0,0), so a
 * `getBoundingClientRect()` reading from one is directly usable as the
 * other's `top`/`left` CSS pixel values.
 */
export function NavItemPositionsProvider({ children }: { children: ReactNode }) {
  const [positions, setPositions] = useState<PositionMap>({});
  return (
    <NavItemPositionsContext.Provider value={{ positions, setPositions }}>
      {children}
    </NavItemPositionsContext.Provider>
  );
}

export function useNavItemPositions() {
  return useContext(NavItemPositionsContext);
}
