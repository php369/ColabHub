import { Link } from 'react-router-dom';
import { LegalPageLayout, LegalSection, TocItem } from './LegalPageLayout';
import { Calendar, Ban, ShieldCheck, RefreshCw, Mail, CreditCard } from 'lucide-react';

const LAST_UPDATED = 'August 20, 2026';
const CONTACT_EMAIL = 'support@colabhub.in';

const TOC: TocItem[] = [
  { id: 'cancel-1', heading: '1. How cancellation works' },
  { id: 'cancel-2', heading: '2. Access after you cancel' },
  { id: 'cancel-3', heading: '3. Automatic end at cycle close' },
  { id: 'cancel-4', heading: '4. What is not cancelled' },
  { id: 'cancel-5', heading: '5. Failed payment and grace' },
  { id: 'cancel-6', heading: '6. Resubscribing' },
  { id: 'cancel-7', heading: '7. Contact' },
];

export function CancellationPolicyPage() {
  return (
    <LegalPageLayout
      title="Cancellation Policy"
      lastUpdated={LAST_UPDATED}
      badge="Subscription Cancellation"
      tocItems={TOC}
    >
      <div className="border-l-2 border-primary pb-8 pl-4 sm:pl-5">
        <p className="text-textSecondary leading-relaxed text-sm sm:text-[15px]">
          An institute-admin can cancel from the billing portal. Cancellation is always at the end
          of the current paid billing cycle — we do not cut access mid-cycle. Related:{' '}
          <Link to="/refund" className="underline hover:text-text font-medium text-primary">
            Refund Policy
          </Link>
          .
        </p>
      </div>

      <LegalSection id="cancel-1" heading="1. How cancellation works" icon={Ban}>
        <p>
          Open the billing portal and choose Cancel subscription. You will be asked to confirm.
          We then instruct Razorpay to end the subscription when the current cycle finishes, not
          immediately.
        </p>
        <p>
          You cannot cancel a subscription that was never successfully set up, or one that is
          already scheduled to end. If Razorpay cannot process the request, the portal will say so
          and nothing is recorded until you try again successfully.
        </p>
      </LegalSection>

      <LegalSection id="cancel-2" heading="2. Access after you cancel" icon={Calendar}>
        <p>
          After you confirm, your institution keeps full access until the end of the cycle you have
          already paid for. The billing portal shows that end date. No further monthly charges are
          collected after that date. There is no extra grace period after a voluntary cancellation.
        </p>
        <p>
          When the cycle ends, the subscription is marked cancelled and portal access is locked.
          For seven days an institute-admin can still open billing to request restore or export.
          ColabHub must approve those requests and send a payment link; there is no self-serve
          checkout after lockout. Other users cannot use the portal until access is restored.
        </p>
      </LegalSection>

      <LegalSection id="cancel-3" heading="3. Automatic end at cycle close" icon={CreditCard}>
        <p>
          You do not have to use Cancel subscription for the subscription to end when the current
          paid cycle finishes. The two cases below keep access through that paid cycle and then
          withdraw it. Neither is a refund of amounts already charged — see the{' '}
          <Link to="/refund" className="underline hover:text-text font-medium text-primary">
            Refund Policy
          </Link>
          .
        </p>
        <p>
          Payment method removed. If a payment method was added and is later deleted, expires, or
          can no longer be debited, you keep access until the end of the cycle already paid. We do
          not take the next charge. Access is then locked under the same one-month data retention
          described below. This applies whether or not DNS verification was completed.
        </p>
        <p>
          DNS still unverified. If you have paid the first cycle but have not completed domain
          (DNS) verification by the end of that cycle, the subscription does not renew. Access to
          finish DNS setup remains until that cycle ends; the subscription then ends. Completing
          DNS verification during the paid cycle unlocks the portal for the remainder of that
          cycle. A successful payment shows intent to take the first cycle — failing to verify DNS
          does not cancel that cycle or create a refund.
        </p>
        <p>
          When we schedule this kind of end, we notify the point of contact on file.
        </p>
      </LegalSection>

      <LegalSection id="cancel-4" heading="4. What is not cancelled" icon={ShieldCheck}>
        <p>
          Cancelling the subscription does not delete your data on request by itself. After access
          ends we keep academic records for one month. Restore and export in that window are
          approved by ColabHub, not a download button on billing. After that window academic data
          is removed and cannot be restored. Issued invoices stay on file. Details are in the{' '}
          <Link to="/privacy" className="underline hover:text-text font-medium text-primary">
            Privacy Policy
          </Link>{' '}
          and{' '}
          <Link to="/terms" className="underline hover:text-text font-medium text-primary">
            Terms of Service
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection id="cancel-5" heading="5. Failed payment and grace" icon={CreditCard}>
        <p>
          If a scheduled charge fails, full access continues for two days. During that grace period
          the institute-admin is asked to pay from the billing page. After grace, access is locked.
          We then keep academic data for one month. Restore during that window is only through an
          approved ColabHub payment link. There is no additional fee or fine.
        </p>
      </LegalSection>

      <LegalSection id="cancel-6" heading="6. Resubscribing" icon={RefreshCw}>
        <p>
          While academic data is still retained, a ColabHub account owner can email a resume
          payment link. An institute-admin can request restore during the first seven days after
          lockout. After the one-month window, academic data is gone and a new enrollment is
          required.
        </p>
        <p>
          A cancellation that is only scheduled (access still active) can be continued from billing
          by adding a payment method. That authorizes Autopay for the next cycle and does not
          charge the plan amount today. After lockout, Keep subscription is no longer available.
        </p>
      </LegalSection>

      <LegalSection id="cancel-7" heading="7. Contact" icon={Mail}>
        <p>
          Questions about cancellation: {' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-text font-medium text-primary">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </LegalSection>
    </LegalPageLayout>
  );
}
