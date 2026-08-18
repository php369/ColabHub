import { Link } from 'react-router-dom';
import { LegalPageLayout, LegalSection, TocItem } from './LegalPageLayout';
import { Receipt, Ban, RefreshCw, CreditCard, Mail } from 'lucide-react';

const LAST_UPDATED = 'August 19, 2026';
const CONTACT_EMAIL = 'support@colabhub.in';

const TOC: TocItem[] = [
  { id: 'refund-1', heading: '1. Paid cycles' },
  { id: 'refund-2', heading: '2. Failed or duplicate charges' },
  { id: 'refund-3', heading: '3. How refunds are issued' },
  { id: 'refund-4', heading: '4. GST invoices' },
  { id: 'refund-5', heading: '5. Contact' },
];

export function RefundPolicyPage() {
  return (
    <LegalPageLayout
      title="Refund Policy"
      lastUpdated={LAST_UPDATED}
      badge="Payments & Refunds"
      tocItems={TOC}
    >
      <div className="border-l-2 border-primary pb-8 pl-4 sm:pl-5">
        <p className="text-textSecondary leading-relaxed text-sm sm:text-[15px]">
          Subscriptions are billed monthly in advance, plus applicable GST, through Razorpay.
          Cancelling does not by itself create a refund for time remaining in the current cycle —
          see the{' '}
          <Link to="/cancellation" className="underline hover:text-text font-medium text-primary">
            Cancellation Policy
          </Link>
          .
        </p>
      </div>

      <LegalSection id="refund-1" heading="1. Paid cycles" icon={Ban}>
        <p>
          Once a billing cycle has been successfully charged, that cycle is generally
          non-refundable. You keep access through the end of that cycle if you cancel. We do not
          prorate unused days of an active cycle as a cash refund.
        </p>
        <p>
          Promotional discounts apply only to the cycle they were redeemed on, as shown on your
          invoice. They do not create a separate credit balance.
        </p>
      </LegalSection>

      <LegalSection id="refund-2" heading="2. Failed or duplicate charges" icon={CreditCard}>
        <p>
          A failed payment is not a completed charge and does not need a refund. If you were charged
          twice for the same cycle, or charged after a cancellation had already taken effect, write
          to us with the invoice date and Razorpay payment reference. We will reverse a genuine
          duplicate or post-cancellation charge.
        </p>
      </LegalSection>

      <LegalSection id="refund-3" heading="3. How refunds are issued" icon={RefreshCw}>
        <p>
          Approved refunds are processed back through Razorpay to the original payment method. Bank
          posting times are outside our control. We will confirm by email when a refund has been
          initiated.
        </p>
      </LegalSection>

      <LegalSection id="refund-4" heading="4. GST invoices" icon={Receipt}>
        <p>
          Each successful payment produces our itemized GST invoice (and Razorpay&apos;s own receipt
          where available). Issued invoices are snapshots and are not edited after the fact. A
          refund, if approved, is documented separately rather than by rewriting the original
          invoice.
        </p>
      </LegalSection>

      <LegalSection id="refund-5" heading="5. Contact" icon={Mail}>
        <p>
          Refund requests:{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-text font-medium text-primary">
            {CONTACT_EMAIL}
          </a>
          . Include your institution name, invoice number or date, and the Razorpay payment id if
          you have it.
        </p>
      </LegalSection>
    </LegalPageLayout>
  );
}
