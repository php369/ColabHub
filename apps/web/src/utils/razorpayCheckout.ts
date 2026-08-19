/**
 * Razorpay Standard Checkout helpers for subscription setup.
 *
 * UPI QR on a *subscription* checkout is UPI Autopay. Prefer the server flag
 * (`upiAutopaySupported`); fall back to the two cycle totals when the flag is
 * missing. Do not use list price — unlimited 100% off uses a ₹1 hold plan.
 */

export const UPI_AUTOPAY_LIMIT_PAISE = 15_00_000;

export function razorpayContactPrefill(phone?: string): string | undefined {
  if (!phone) return undefined;
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  if (phone.trim().startsWith('+') && digits.length >= 10) return `+${digits}`;
  return undefined;
}

export function razorpayPrefill(opts: { name?: string; email?: string; phone?: string }) {
  const contact = razorpayContactPrefill(opts.phone);
  const prefill: Record<string, string> = {};
  if (opts.name?.trim()) prefill.name = opts.name.trim();
  if (opts.email?.trim()) prefill.email = opts.email.trim();
  if (contact) prefill.contact = contact;
  return Object.keys(prefill).length ? prefill : undefined;
}

function inferUpiFromCycles(cycleOnePaise?: number, cycleTwoPaise?: number): boolean {
  if (cycleOnePaise == null || cycleTwoPaise == null) return false;
  if (cycleOnePaise === 0 && cycleTwoPaise === 0) return true;
  const authPaise = cycleOnePaise > 0 ? cycleOnePaise : cycleTwoPaise;
  return authPaise > 0 && authPaise <= UPI_AUTOPAY_LIMIT_PAISE && cycleTwoPaise <= UPI_AUTOPAY_LIMIT_PAISE;
}

/** Hide UPI when this mandate cannot be registered on Autopay (typically > ₹15,000/cycle). */
export function razorpayCheckoutMethodOptions(opts: {
  upiAutopaySupported?: boolean;
  cycleOnePaise?: number;
  cycleTwoPaise?: number;
}) {
  const offerUpi = opts.upiAutopaySupported === true
    || (opts.upiAutopaySupported !== false && inferUpiFromCycles(opts.cycleOnePaise, opts.cycleTwoPaise))
    || (opts.cycleOnePaise === 0 && opts.cycleTwoPaise === 0);
  if (offerUpi) return undefined;
  return { upi: false, card: true, netbanking: true };
}
