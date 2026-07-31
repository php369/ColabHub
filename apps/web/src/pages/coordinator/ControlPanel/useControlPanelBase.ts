import { useLocation } from 'react-router-dom';

/**
 * Control Panel is mounted at two different base paths (coordinator's own
 * `/dashboard/control` and admin's `/dashboard/admin/control`, same routes/
 * components either way) — every sub-page's `PageHeader` breadcrumb needs the
 * right base path and root label for whichever mount it's rendered under.
 */
export function useControlPanelBase() {
  const location = useLocation();
  const isAdmin = location.pathname.includes('/admin/control');
  const basePath = isAdmin ? '/dashboard/admin/control' : '/dashboard/control';
  const rootLabel = isAdmin ? 'Coordinator Control' : 'Control Panel';
  return { isAdmin, basePath, rootLabel };
}
