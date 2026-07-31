import { Routes, Route } from 'react-router-dom';
import { Breadcrumb } from '../../../components/ui/Breadcrumb';
import { useRouteTransitionLocation } from '../../../contexts/RouteTransitionContext';
import { TermListPage } from './components/TermListPage';
import { TermDetailPage } from './components/TermDetailPage';
import { TrackWizardPage } from './components/TrackWizardPage';
import { ArchiveBrowserPage } from './components/ArchiveBrowserPage';
import { ArchiveTermDetailPage } from './components/ArchiveTermDetailPage';

const BASE_PATH = '/dashboard/admin/terms';

export function AdminTermPlan() {
  const location = useRouteTransitionLocation((pathname) => pathname.includes(BASE_PATH));

  const getBreadcrumbs = () => {
    const crumbs: { label: string; path?: string }[] = [
      { label: 'Dashboard', path: '/dashboard' },
      { label: 'Term Plan', path: BASE_PATH },
    ];

    const parts = location.pathname.replace(BASE_PATH, '').split('/').filter(Boolean);

    if (parts[0] === 'archive') {
      crumbs.push({ label: 'Past Terms', path: `${BASE_PATH}/archive` });
      if (parts[1]) {
        crumbs.push({ label: 'Term Detail', path: `${BASE_PATH}/archive/${parts[1]}` });
      }
      if (parts[2] === 'tracks' && parts[3]) {
        crumbs.push({ label: 'Track' });
      }
    } else if (parts[0]) {
      crumbs.push({ label: 'Term Detail', path: `${BASE_PATH}/${parts[0]}` });
      if (parts[1] === 'tracks' && parts[2]) {
        crumbs.push({ label: 'Track' });
      }
    }

    if (crumbs.length > 0) {
      const last = crumbs[crumbs.length - 1];
      crumbs[crumbs.length - 1] = { label: last.label };
    }

    return crumbs;
  };

  return (
    <div className="min-h-screen p-6 max-w-[1400px] mx-auto pb-20">
      <div className="mb-6">
        <Breadcrumb items={getBreadcrumbs()} className="mb-4" />
      </div>

      <Routes location={location}>
        <Route index element={<TermListPage />} />
        <Route path="archive" element={<ArchiveBrowserPage />} />
        <Route path="archive/:termId" element={<ArchiveTermDetailPage />} />
        <Route path="archive/:termId/tracks/:trackId" element={<TrackWizardPage forceReadOnly />} />
        <Route path=":termId" element={<TermDetailPage />} />
        <Route path=":termId/tracks/:trackId" element={<TrackWizardPage />} />
      </Routes>
    </div>
  );
}
