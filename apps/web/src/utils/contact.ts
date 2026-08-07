import { toast } from 'sonner';

/**
 * ColabHub's own support channel — the platform vendor's contact, not a
 * per-institution literal (same category as the brand name/logo), so this
 * is deliberately not sourced from SystemConfig/useInstituteInfo.
 */
export const SUPPORT_EMAIL = 'support@colabhub.in';

/**
 * Copies the support email to the clipboard instead of relying on a mailto:
 * link, which silently does nothing on a machine with no default mail
 * client configured (common — dev machines, work laptops without Outlook/
 * Mail set up).
 */
export function copySupportEmail(): void {
  navigator.clipboard.writeText(SUPPORT_EMAIL).then(
    () => toast.success(`Copied ${SUPPORT_EMAIL} to clipboard`),
    () => toast.error(`Could not copy — reach us at ${SUPPORT_EMAIL}`)
  );
}
