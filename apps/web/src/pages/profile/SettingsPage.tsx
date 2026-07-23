import { useAuth } from '../../contexts/AuthContext';
import { CalendarConnectCard } from '../../components/meetings/CalendarConnectCard';

/**
 * Account-level settings, currently just the Google Calendar connection —
 * previously only reachable from the student/faculty Meetings pages, which
 * left coordinator/admin with no way to manage it after onboarding.
 */
export function SettingsPage() {
  const { user } = useAuth();
  const showCalendar = user?.role !== 'view-only';

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm text-muted-foreground">Manage your account connections.</p>
      </div>

      {showCalendar
        ? <CalendarConnectCard />
        : (
          <p className="text-sm text-muted-foreground">
            There's nothing to configure here for your account yet.
          </p>
        )}
    </div>
  );
}
