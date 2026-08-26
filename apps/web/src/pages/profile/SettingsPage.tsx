import { Navigate } from 'react-router-dom';
import { ROUTES } from '../../utils/constants';

/** Settings merged into Profile (VD7). Keep this redirect for bookmarks. */
export function SettingsPage() {
  return <Navigate to={ROUTES.PROFILE} replace />;
}
