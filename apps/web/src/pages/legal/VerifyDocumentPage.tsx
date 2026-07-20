import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, Loader2 } from 'lucide-react';
import { api } from '../../utils/api';
import { useInstituteInfo } from './useInstituteInfo';

interface VerificationInfo {
  documentId: string;
  signed: boolean;
  approvedAt?: string;
  approverName?: string;
  documentSha256?: string;
  certificate?: {
    version: number;
    fingerprintSha256: string;
    status: string;
    validFrom: string;
    validTo: string;
  };
}

/**
 * QR-code verification portal (D28/Phase 10) — the destination printed on every cryptographically
 * signed MoM. Unauthenticated, reachable by anyone with a printed/exported copy. Confirms the
 * document was issued by this system without exposing meeting content or student identities (see
 * getMomVerificationInfo's own comment in meetingService.ts).
 */
export function VerifyDocumentPage() {
  const { docId } = useParams<{ docId: string }>();
  const { instituteName } = useInstituteInfo();
  const [status, setStatus] = useState<'loading' | 'found' | 'not-found'>('loading');
  const [info, setInfo] = useState<VerificationInfo | null>(null);

  useEffect(() => {
    if (!docId) {
      setStatus('not-found');
      return;
    }
    let cancelled = false;
    api.get<VerificationInfo>(`/public/verify/${docId}`)
      .then((response) => {
        if (cancelled) return;
        if (response.success && response.data) {
          setInfo(response.data);
          setStatus('found');
        } else {
          setStatus('not-found');
        }
      })
      .catch(() => !cancelled && setStatus('not-found'));
    return () => {
      cancelled = true;
    };
  }, [docId]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-6">
        {status === 'loading' && (
          <div className="flex flex-col items-center gap-3 py-8 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">Verifying document...</p>
          </div>
        )}

        {status === 'not-found' && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <ShieldAlert className="w-10 h-10 text-red-500" />
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Document not found</h1>
            <p className="text-sm text-slate-500">
              No signed document matches this ID. If you scanned a QR code, the document may have
              been re-issued, or this link may be incorrect.
            </p>
          </div>
        )}

        {status === 'found' && info && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col items-center gap-3 text-center">
              <ShieldCheck className="w-10 h-10 text-emerald-600" />
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Signature verified</h1>
              <p className="text-sm text-slate-500">
                This document was cryptographically signed by {instituteName}'s project portal.
              </p>
            </div>
            <dl className="text-sm divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {info.approverName && (
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500">Approved by</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">{info.approverName}</dd>
                </div>
              )}
              {info.approvedAt && (
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500">Approved on</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">{new Date(info.approvedAt).toLocaleString()}</dd>
                </div>
              )}
              {info.certificate && (
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500">Certificate</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">v{info.certificate.version} ({info.certificate.status})</dd>
                </div>
              )}
              {info.documentSha256 && (
                <div className="py-2">
                  <dt className="text-slate-500 mb-1">Document SHA-256</dt>
                  <dd className="font-mono text-[11px] break-all text-slate-700 dark:text-slate-300">{info.documentSha256}</dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}
