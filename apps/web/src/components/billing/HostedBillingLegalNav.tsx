const linkClass = 'underline-offset-2 hover:underline';

/** Terms / Privacy / Refund / Cancellation — ColabHub pages, never Razorpay's. */
export function HostedBillingLegalNav({
  className,
  linkClassName = linkClass,
}: {
  className?: string;
  linkClassName?: string;
}) {
  return (
    <nav aria-label="Legal" className={className}>
      <a href="/terms" target="_blank" rel="noreferrer" className={linkClassName}>Terms</a>
      <span aria-hidden="true">·</span>
      <a href="/privacy" target="_blank" rel="noreferrer" className={linkClassName}>Privacy</a>
      <span aria-hidden="true">·</span>
      <a href="/refund" target="_blank" rel="noreferrer" className={linkClassName}>Refund</a>
      <span aria-hidden="true">·</span>
      <a href="/cancellation" target="_blank" rel="noreferrer" className={linkClassName}>Cancellation</a>
    </nav>
  );
}
