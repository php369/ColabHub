/**
 * Checkout.js method filter: card and netbanking only. UPI Autopay is not offered
 * on subscriptions (mandate UX + ₹15k cap), including onboarding and payment-method update.
 */
export function razorpayCheckoutMethodOptions() {
  return {
    upi: false,
    card: true,
    netbanking: true,
    wallet: false,
    emi: false,
    paylater: false,
  };
}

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
