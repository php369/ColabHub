import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, Loader2, ArrowLeft } from 'lucide-react';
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
    <div className="min-h-screen bg-background text-text relative flex flex-col items-center justify-center px-4 py-10">
      {/* Same pure-CSS backdrop as the landing hero / auth shell — one
          product, one look. Kept subtle: this is a single-purpose QR-scan
          destination, usually opened on a phone. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[360px]">
        <div
          className="absolute inset-0"
          style={{ background: 'radial-gradient(ellipse 60% 60% at 50% 0%, color-mix(in oklch, var(--primary) 6%, transparent), transparent 70%)' }}
        />
      </div>

      <div className="relative z-10 flex items-center gap-2 mb-6">
        <img src="/branding/ColabHub-Logo.svg" alt="" className="h-6 w-6 object-contain" />
        <span className="font-brand text-base font-bold tracking-tight text-text">ColabHub</span>
      </div>

      <div className="relative z-10 w-full max-w-md rounded-lg border border-border bg-surface shadow-[0_16px_48px_-24px_oklch(18%_0.02_260/0.25)] p-6 sm:p-8">
        {status === 'loading' && (
          <div className="flex flex-col items-center gap-3 py-10 text-textSecondary">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <p className="text-sm">Verifying document...</p>
          </div>
        )}

        {status === 'not-found' && (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <div className="w-14 h-14 rounded-full bg-destructive/10 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7 text-destructive" />
            </div>
            <h1 className="font-heading text-lg font-bold text-text">Document not found</h1>
            <p className="text-sm text-textSecondary leading-relaxed">
              No signed document matches this ID. If you scanned a QR code, the document may have
              been re-issued, or this link may be incorrect.
            </p>
          </div>
        )}

        {status === 'found' && info && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="w-14 h-14 rounded-full bg-success/10 flex items-center justify-center">
                <ShieldCheck className="w-7 h-7 text-success" />
              </div>
              <div>
                <h1 className="font-heading text-lg font-bold text-text">Signature verified</h1>
                <p className="mt-1 text-sm text-textSecondary leading-relaxed">
                  This document was cryptographically signed by {instituteName}'s project portal.
                </p>
              </div>
            </div>
            <dl className="text-sm divide-y divide-border border-t border-border">
              {info.approverName && (
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-textSecondary">Approved by</dt>
                  <dd className="font-medium text-text text-right">{info.approverName}</dd>
                </div>
              )}
              {info.approvedAt && (
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-textSecondary">Approved on</dt>
                  <dd className="font-medium text-text text-right">{new Date(info.approvedAt).toLocaleString()}</dd>
                </div>
              )}
              {info.certificate && (
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-textSecondary">Certificate</dt>
                  <dd className="font-medium text-text text-right">v{info.certificate.version} ({info.certificate.status})</dd>
                </div>
              )}
              {info.documentSha256 && (
                <div className="py-2.5">
                  <dt className="text-textSecondary mb-1">Document SHA-256</dt>
                  <dd className="font-mono text-[11px] break-all text-textSecondary">{info.documentSha256}</dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </div>

      <Link
        to="/"
        className="relative z-10 mt-6 inline-flex items-center gap-1.5 text-xs font-medium text-textSecondary hover:text-text transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to home
      </Link>
    </div>
  );
}
