import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Loader2, PenTool, UploadCloud, Unlink } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';

/** P9A.6: data layer migrated to TanStack Query (was raw useEffect+api.*). */
export function SettingsPage() {
  const { user, updateUser } = useAuth();
  const [searchParams] = useSearchParams();
  const signatureInputRef = useRef<HTMLInputElement>(null);
  const isFaculty = user?.role === 'faculty' || user?.role === 'coordinator';

  const calendarStatusQuery = useApiQuery<{ connected: boolean }>(
    queryKeys.settings.calendarStatus(),
    () => api.get('/google-calendar/status'),
    { staleTime: staleTimes.standard }
  );
  const calendarConnected = calendarStatusQuery.data?.connected ?? null;

  useEffect(() => {
    const calendarParam = searchParams.get('calendar');
    if (calendarParam === 'connected') toast.success('Google Calendar connected');
    if (calendarParam === 'error') toast.error('Failed to connect Google Calendar');
    if (calendarParam === 'denied') toast('Google Calendar connection was cancelled');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connectCalendar = useApiMutation<{ url: string }, void>(
    () => api.get('/google-calendar/connect'),
    {
      onSuccess: (data) => {
        if (data?.url) window.location.href = data.url;
        else toast.error('Failed to start Google Calendar connection');
      },
    }
  );

  const disconnectCalendar = useApiMutation<unknown, void>(
    () => api.delete('/google-calendar/disconnect'),
    { successMessage: 'Google Calendar disconnected', invalidates: [queryKeys.settings.calendarStatus()] }
  );

  const uploadSignature = useApiMutation<{ signatureUrl?: string }, FormData>(
    (fd) => api.post('/users/me/signature', fd),
    {
      successMessage: 'Signature uploaded — it will be attached to every MoM you approve',
      onSuccess: (data) => updateUser({ signatureUrl: data?.signatureUrl }),
      onSettled: () => {
        if (signatureInputRef.current) signatureInputRef.current.value = '';
      },
    }
  );

  const handleSignatureChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) {
      toast.error('Signature must be a PNG or JPEG image');
      return;
    }
    const formData = new FormData();
    formData.append('file', file);
    uploadSignature.mutate(formData);
  };

  return (
    <div className="min-h-screen p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-cyan-600 to-blue-600 dark:from-cyan-400 dark:to-blue-400">
          Settings
        </h1>
        <p className="text-slate-500 dark:text-slate-400 mt-1">Manage your calendar and account preferences.</p>
      </div>

      <Card>
        <CardContent className="p-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-cyan-50 text-cyan-600 rounded-xl border border-cyan-100">
              <CalendarDays className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">Google Calendar</h3>
              <p className="text-sm text-slate-500">
                {calendarConnected === null ? 'Checking status...' : calendarConnected
                  ? 'Connected — meetings sync automatically to your calendar.'
                  : 'Connect to get meetings added to your Google Calendar automatically.'}
              </p>
            </div>
          </div>
          {calendarConnected ? (
            <Button variant="outline" className="text-red-600 border-red-200 hover:bg-red-50" onClick={() => disconnectCalendar.mutate()}>
              <Unlink className="w-4 h-4 mr-2" /> Disconnect
            </Button>
          ) : (
            <Button className="bg-cyan-600 hover:bg-cyan-700 text-white" onClick={() => connectCalendar.mutate()} disabled={connectCalendar.isPending || calendarConnected === null}>
              {connectCalendar.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
              Connect
            </Button>
          )}
        </CardContent>
      </Card>

      {isFaculty && (
        <Card>
          <CardContent className="p-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100">
                <PenTool className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">Digital Signature</h3>
                <p className="text-sm text-slate-500">
                  {user?.signatureUrl ? 'Attached to every MoM you approve.' : 'Upload once — used automatically when you approve minutes of meeting.'}
                </p>
                {user?.signatureUrl && (
                  <img src={user.signatureUrl} alt="Your signature" className="h-10 mt-2 object-contain" />
                )}
              </div>
            </div>
            <div>
              <input ref={signatureInputRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={handleSignatureChange} />
              <Button variant="outline" onClick={() => signatureInputRef.current?.click()} disabled={uploadSignature.isPending}>
                {uploadSignature.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <UploadCloud className="w-4 h-4 mr-2" />}
                {user?.signatureUrl ? 'Replace' : 'Upload'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
