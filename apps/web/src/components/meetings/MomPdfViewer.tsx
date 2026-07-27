import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2 } from 'lucide-react';
import { api } from '../../utils/api';
import { useAuth } from '../../contexts/AuthContext';

interface MomPdfViewerProps {
  meetingId: string;
  variant: 'draft' | 'signed';
  title: string;
  onClose: () => void;
}

/**
 * View-only MoM renderer (D28/Phase 10). Canvas-only — no text/annotation layer, so there is
 * nothing to select/copy and no native PDF.js print/download UI. Bytes come from an authenticated
 * streaming endpoint, never a presigned URL (see mom_signing_new_implementation_plan.md §5 for why
 * that distinction matters). This deters casual download/print; it cannot stop a technically
 * motivated user from reading the fetched bytes in DevTools or scripting page screenshots — the
 * per-page watermark exists for that residual case, as a traceability deterrent, not a technical
 * block. Stated here, not oversold.
 */
export function MomPdfViewer({ meetingId, variant, title, onClose }: MomPdfViewerProps) {
  const { user } = useAuth();
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function render() {
      try {
        setStatus('loading');

        // Lazy-loaded: pdfjs-dist is a multi-hundred-KB dependency that has no
        // business in the main app bundle for users who never open a MoM.
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url
        ).toString();

        const res = await api.get(`/meetings/${meetingId}/mom/file?variant=${variant}`);
        if (!res.success) {
          throw new Error(res.error?.message || 'Failed to load the document');
        }
        // Never URL.createObjectURL() this — that produces an openable blob:
        // URL, which is exactly the native-viewer bypass this component exists
        // to avoid. Read the bytes directly into pdfjs instead.
        const arrayBuffer = await (res.data as unknown as Response).arrayBuffer();
        if (cancelled) return;

        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        if (cancelled) return;

        const container = containerRef.current;
        if (!container) return;
        container.innerHTML = '';

        const watermarkText = `${user?.name || user?.email || 'Viewer'} • ${new Date().toLocaleString()}`;

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          if (cancelled) return;
          const page = await pdf.getPage(pageNum);
          const viewport = page.getViewport({ scale: 1.4 });

          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = 'mb-4 shadow-md mx-auto block max-w-full h-auto bg-white';
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;

          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          if (cancelled) return;

          // Watermark is burned into the same canvas pixels (not a separate DOM
          // layer), so a screenshot of the rendered page carries it too.
          ctx.save();
          ctx.globalAlpha = 0.12;
          ctx.fillStyle = '#000000';
          ctx.font = `${Math.max(14, viewport.width / 26)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.translate(viewport.width / 2, viewport.height / 2);
          ctx.rotate(-Math.PI / 6);
          for (let y = -viewport.height; y < viewport.height; y += 140) {
            ctx.fillText(watermarkText, 0, y);
          }
          ctx.restore();

          container.appendChild(canvas);
        }

        if (!cancelled) setStatus('ready');
      } catch (error: any) {
        if (!cancelled) {
          setErrorMessage(error?.message || 'Failed to render the document');
          setStatus('error');
        }
      }
    }

    render();
    return () => {
      cancelled = true;
    };
  }, [meetingId, variant, user?.name, user?.email]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 bg-black/80 z-[100] flex flex-col" onContextMenu={(e) => e.preventDefault()}>
      <div className="flex items-center justify-between px-4 py-3 bg-surface border-b border-border shrink-0">
        <h3 className="text-sm font-semibold truncate text-text">{title}</h3>
        <button onClick={onClose} className="p-1.5 rounded hover:bg-surfaceAlt" aria-label="Close">
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="flex-1 overflow-auto bg-surfaceAlt p-4" onContextMenu={(e) => e.preventDefault()}>
        {status === 'loading' && (
          <div className="h-full flex items-center justify-center gap-2 text-textSecondary">
            <Loader2 className="w-5 h-5 animate-spin" /> Loading document...
          </div>
        )}
        {status === 'error' && (
          <div className="h-full flex items-center justify-center text-error text-sm">{errorMessage}</div>
        )}
        <div ref={containerRef} className={status === 'ready' ? '' : 'hidden'} />
      </div>
      <div className="px-4 py-2 bg-surface border-t border-border text-[11px] text-textSecondary shrink-0">
        View-only document. Downloading and printing are disabled here; the watermark ties any
        screenshot back to your account.
      </div>
    </div>,
    document.body
  );
}
