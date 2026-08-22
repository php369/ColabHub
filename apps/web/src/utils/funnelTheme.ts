import { cn } from '../lib/utils';

/** Canonical palette for the hosted funnel (onboarding, billing, enroll). */
export const FUNNEL_INK = {
  terra: '#B85C38',
  terraDeep: '#9E4C2C',
  terraHover: '#A04E2E',
  charcoal: '#2E2A26',
  sub: '#7A736A',
  faint: '#A8A094',
  cream: '#F3EDE2',
  creamText: '#FFF8F2',
  bg: '#FAF7F2',
  surface: '#FFFDF9',
  panel: '#1C3641',
  navy: '#1C3641',
  teal: '#5E8E9C',
  tealLight: '#9FC1CB',
  border: '#E7E0D4',
  error: '#BE4D3A',
} as const;

/** Razorpay Checkout.js cannot read CSS variables — literal hex only. */
export const FUNNEL_RAZORPAY_THEME_HEX = FUNNEL_INK.terra;

/** Wizard footer primary CTA (52px, full-width steps). */
export const funnelCtaPrimaryClass =
  'flex h-[52px] items-center justify-center gap-2 rounded-xl bg-[#B85C38] text-[15px] font-bold text-[#FFF8F2] shadow-[0_12px_28px_-12px_rgba(184,92,56,0.55)] transition-all hover:bg-[#A04E2E] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40 focus-visible:ring-offset-2';

/** Inline funnel actions (OTP verify, Connect calendar). */
export const funnelCtaInlineClass =
  'flex h-10 items-center gap-1.5 rounded-lg bg-[#B85C38] px-3.5 text-[13px] font-bold text-white transition-colors hover:bg-[#A04E2E] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40';

/** Wizard footer back control. */
export const funnelBackButtonClass =
  'flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl border border-[#E7E0D4] bg-white text-[#7A736A] transition-colors hover:border-[#C9BFAF] hover:text-[#2E2A26] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40';

/** Billing / hosted checkout compact primary. */
export const funnelBillingCtaClass =
  'inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#B85C38] px-4 text-sm font-semibold text-[#FFF8F2] transition-colors hover:bg-[#A04E2E] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40';

export function funnelCtaPrimary(className?: string) {
  return cn(funnelCtaPrimaryClass, className);
}

export function funnelCtaInline(className?: string) {
  return cn(funnelCtaInlineClass, className);
}

/** National number length when institute uses +91 (default for existing deployments). */
export const DEFAULT_MOBILE_NATIONAL_LENGTH = 10;

/** Strip dial code prefix and return digits-only national number for display/storage. */
export function stripDialCode(dialCode: string | undefined, fullNumber: string): string {
  const digits = fullNumber.replace(/\D/g, '');
  if (!dialCode) return digits;
  const dialDigits = dialCode.replace(/\D/g, '');
  if (dialDigits && digits.startsWith(dialDigits)) {
    return digits.slice(dialDigits.length);
  }
  return digits;
}

export function mobileNationalPattern(length = DEFAULT_MOBILE_NATIONAL_LENGTH): RegExp {
  return new RegExp(`^\\d{${length}}$`);
}

export function formatMobileWithDial(dialCode: string | undefined, national: string): string {
  const dial = dialCode?.trim() || '';
  return dial ? `${dial} ${national}` : national;
}
