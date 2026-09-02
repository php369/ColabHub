import { ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';
import { Button } from './Button';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  onConfirm: () => void;
  /**
   * Pass a boolean to run in "managed" mode: the confirm button shows an inline
   * spinner while true, the dialog does NOT auto-close on confirm (the caller
   * closes it once the async work settles), and Cancel is disabled meanwhile.
   * Omit entirely for the legacy fire-and-close behaviour.
   */
  loading?: boolean;
}

/**
 * Canonical replacement for `window.confirm` and the legacy `ConfirmationModal`
 * (P9A.3 shadcn convergence) — built on the plain `dialog` primitive, not
 * `alert-dialog`. D9 fix: Radix's `AlertDialog` is modal-by-design and does
 * NOT close on an outside click (confirmed live, and it has no supported
 * `onPointerDownOutside` override to add it — TS itself rejects the prop).
 * The plain `Dialog` primitive closes on outside click and Escape by
 * default, which is exactly "cancel" for every caller of this component —
 * never "confirm" — so it's a safe, standard default, not a special case.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  destructive = false,
  onConfirm,
  loading,
}: ConfirmDialogProps) {
  const managed = loading !== undefined;
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!(managed && loading)) onOpenChange(next); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={managed && loading} onClick={() => onOpenChange(false)}>
            {cancelText}
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'default'}
            loading={managed ? loading : undefined}
            onClick={() => { onConfirm(); if (!managed) onOpenChange(false); }}
          >
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
