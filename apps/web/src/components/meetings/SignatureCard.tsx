import { useRef } from 'react';
import { PenTool, Loader2, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { api } from '../../utils/api';
import { useApiMutation } from '../../hooks/api/useApiQuery';
import { Button } from '../ui/Button';
import { Card, CardContent } from '../ui/Card';

/**
 * Faculty digital signature upload — stamped onto every MoM they approve.
 * Was on the standalone SettingsPage; now embedded in the faculty Meetings
 * page next to the other meeting-related preferences.
 */
export function SignatureCard() {
  const { user, updateUser } = useAuth();
  const signatureInputRef = useRef<HTMLInputElement>(null);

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
  );
}
