/**
 * Razorpay Standard Checkout helpers for subscription setup.
 *
 * UPI QR on a *subscription* checkout is UPI Autopay. Eligibility is decided
 * server-side from the mandate Razorpay will actually create (discounted plan /
 * ₹1 hold), not the list price — see `upiAutopaySupported` on checkout/preview.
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

/** Hide UPI in Checkout when the server says Autopay/QR cannot be minted for this mandate. */
export function razorpayCheckoutMethodOptions(upiAutopaySupported: boolean | undefined) {
  if (upiAutopaySupported) return undefined;
  return { upi: false, card: true, netbanking: true };
}
