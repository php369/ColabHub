import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Loader2, PenTool, UploadCloud, Unlink } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { api } from '../../utils/api';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';

export function SettingsPage() {
  const { user, updateUser } = useAuth();
  const [searchParams] = useSearchParams();
  const [calendarConnected, setCalendarConnected] = useState<boolean | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const signatureInputRef = useRef<HTMLInputElement>(null);
  const isFaculty = user?.role === 'faculty' || user?.role === 'coordinator';

  useEffect(() => {
    fetchCalendarStatus();
    const calendarParam = searchParams.get('calendar');
    if (calendarParam === 'connected') toast.success('Google Calendar connected');
    if (calendarParam === 'error') toast.error('Failed to connect Google Calendar');
    if (calendarParam === 'denied') toast('Google Calendar connection was cancelled');
  }, []);

  const fetchCalendarStatus = async () => {
    try {
      const response = await api.get('/google-calendar/status');
      if (response.success) setCalendarConnected((response.data as any)?.connected ?? false);
    } catch {
      setCalendarConnected(false);
    }
  };

  const connectCalendar = async () => {
    setConnecting(true);
    try {
      const response = await api.get('/google-calendar/connect');
      if (response.success && (response.data as any)?.url) {
        window.location.href = (response.data as any).url;
      } else {
        toast.error('Failed to start Google Calendar connection');
        setConnecting(false);
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to start Google Calendar connection');
      setConnecting(false);
    }
  };

  const disconnectCalendar = async () => {
    try {
      const response = await api.delete('/google-calendar/disconnect');
      if (response.success) {
        toast.success('Google Calendar disconnected');
        setCalendarConnected(false);
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to disconnect Google Calendar');
    }
  };

  const handleSignatureChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) {
      toast.error('Signature must be a PNG or JPEG image');
      return;
    }
    setUploadingSignature(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await api.post('/users/me/signature', formData);
      if (response.success) {
        updateUser({ signatureUrl: (response.data as any)?.signatureUrl });
        toast.success('Signature uploaded — it will be attached to every MoM you approve');
      } else {
        toast.error(response.error?.message || 'Failed to upload signature');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to upload signature');
    } finally {
      setUploadingSignature(false);
      if (signatureInputRef.current) signatureInputRef.current.value = '';
    }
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
            <Button variant="outline" className="text-red-600 border-red-200 hover:bg-red-50" onClick={disconnectCalendar}>
              <Unlink className="w-4 h-4 mr-2" /> Disconnect
            </Button>
          ) : (
            <Button className="bg-cyan-600 hover:bg-cyan-700 text-white" onClick={connectCalendar} disabled={connecting || calendarConnected === null}>
              {connecting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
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
              <Button variant="outline" onClick={() => signatureInputRef.current?.click()} disabled={uploadingSignature}>
                {uploadingSignature ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <UploadCloud className="w-4 h-4 mr-2" />}
                {user?.signatureUrl ? 'Replace' : 'Upload'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
