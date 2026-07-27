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
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface rounded-lg shadow-[0_8px_24px_oklch(0%_0_0/0.08)] border border-border p-6">
        {status === 'loading' && (
          <div className="flex flex-col items-center gap-3 py-8 text-textSecondary">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">Verifying document...</p>
          </div>
        )}

        {status === 'not-found' && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <ShieldAlert className="w-10 h-10 text-destructive" />
            <h1 className="text-lg font-semibold text-text">Document not found</h1>
            <p className="text-sm text-textSecondary">
              No signed document matches this ID. If you scanned a QR code, the document may have
              been re-issued, or this link may be incorrect.
            </p>
          </div>
        )}

        {status === 'found' && info && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col items-center gap-3 text-center">
              <ShieldCheck className="w-10 h-10 text-success" />
              <h1 className="text-lg font-semibold text-text">Signature verified</h1>
              <p className="text-sm text-textSecondary">
                This document was cryptographically signed by {instituteName}'s project portal.
              </p>
            </div>
            <dl className="text-sm divide-y divide-border border-t border-border">
              {info.approverName && (
                <div className="flex justify-between py-2">
                  <dt className="text-textSecondary">Approved by</dt>
                  <dd className="font-medium text-text">{info.approverName}</dd>
                </div>
              )}
              {info.approvedAt && (
                <div className="flex justify-between py-2">
                  <dt className="text-textSecondary">Approved on</dt>
                  <dd className="font-medium text-text">{new Date(info.approvedAt).toLocaleString()}</dd>
                </div>
              )}
              {info.certificate && (
                <div className="flex justify-between py-2">
                  <dt className="text-textSecondary">Certificate</dt>
                  <dd className="font-medium text-text">v{info.certificate.version} ({info.certificate.status})</dd>
                </div>
              )}
              {info.documentSha256 && (
                <div className="py-2">
                  <dt className="text-textSecondary mb-1">Document SHA-256</dt>
                  <dd className="font-mono text-[11px] break-all text-textSecondary">{info.documentSha256}</dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}
