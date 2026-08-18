import { cn } from '../../../utils/cn';

export type UpiAppId =
  | 'phonepe'
  | 'paytm'
  | 'googlepay'
  | 'bhim'
  | 'cred'
  | 'amazonpay'
  | 'navi'
  | 'upi';

/** Square SVG assets in `public/icons/upi/` (48×48 source art, rendered at 32px in UI). */
export const UPI_LOGO_SRC: Record<UpiAppId, string> = {
  phonepe: '/icons/upi/phonepe.svg',
  paytm: '/icons/upi/paytm.svg',
  googlepay: '/icons/upi/googlepay.svg',
  bhim: '/icons/upi/bhim.svg',
  cred: '/icons/upi/cred.svg',
  amazonpay: '/icons/upi/amazonpay.svg',
  navi: '/icons/upi/navi.svg',
  upi: '/icons/upi/bhim.svg',
};

interface UpiSvgLogoProps {
  app: UpiAppId;
  className?: string;
  size?: number;
}

export function UpiSvgLogo({ app, className, size = 32 }: UpiSvgLogoProps) {
  const label = upiAppLabel(app);
  return (
    <img
      src={UPI_LOGO_SRC[app]}
      alt=""
      aria-label={label}
      width={size}
      height={size}
      className={cn('shrink-0 object-contain', className)}
      draggable={false}
    />
  );
}

const PHONEPE_HANDLES = new Set(['ybl', 'ibl', 'axl', 'phonepe']);
const GOOGLEPAY_HANDLES = /^ok[a-z0-9]+$/;

function vpaHandle(vpa?: string): string | undefined {
  return vpa?.split('@').pop()?.toLowerCase();
}

export function detectUpiApp(vpa?: string, wallet?: string): UpiAppId {
  const probe = `${vpa ?? ''} ${wallet ?? ''}`.toLowerCase().trim();
  if (!probe) return 'upi';

  const handle = vpaHandle(vpa);

  if (probe.includes('phonepe') || (handle && PHONEPE_HANDLES.has(handle))) return 'phonepe';
  if (probe.includes('paytm') || handle === 'paytm') return 'paytm';
  if (probe.includes('googlepay') || probe.includes('gpay') || (handle && GOOGLEPAY_HANDLES.test(handle))) return 'googlepay';
  if (probe.includes('amazon') || handle === 'apl') return 'amazonpay';
  if (probe.includes('cred') || handle === 'cred') return 'cred';
  if (probe.includes('navi') || handle === 'naviaxis') return 'navi';
  if (probe.includes('bhim') || handle === 'upi' || handle === 'npci') return 'bhim';

  return 'upi';
}

export function upiAppLabel(app: UpiAppId): string {
  switch (app) {
    case 'phonepe': return 'PhonePe';
    case 'paytm': return 'Paytm';
    case 'googlepay': return 'Google Pay';
    case 'bhim': return 'BHIM';
    case 'cred': return 'CRED';
    case 'amazonpay': return 'Amazon Pay';
    case 'navi': return 'Navi';
    default: return 'UPI';
  }
}

export function UpiAppLogo({ app, className, size = 32 }: UpiSvgLogoProps) {
  return <UpiSvgLogo app={app} className={className} size={size} />;
}
