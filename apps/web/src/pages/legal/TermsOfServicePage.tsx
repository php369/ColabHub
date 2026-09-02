import { Link } from 'react-router-dom';
import { LegalPageLayout, LegalSection, TocItem } from './LegalPageLayout';
import {
  Building2,
  UserCheck,
  CheckCircle2,
  Copyright,
  FileCode,
  GraduationCap,
  Calendar,
  Activity,
  CreditCard,
  AlertTriangle,
  ShieldAlert,
  FileEdit,
  Scale,
  Mail,
} from 'lucide-react';

const LAST_UPDATED = 'August 27, 2026';
const CONTACT_EMAIL = 'support@colabhub.in';

const TOS_TOC: TocItem[] = [
  { id: 'tos-1', heading: '1. Who we are' },
  { id: 'tos-2', heading: '2. Eligibility & Participation' },
  { id: 'tos-3', heading: '3. Acceptable Use' },
  { id: 'tos-4', heading: '4. Our Platform & IP' },
  { id: 'tos-5', heading: '5. Your Content & IP' },
  { id: 'tos-6', heading: '6. Academic Records' },
  { id: 'tos-7', heading: '7. Google Calendar' },
  { id: 'tos-8', heading: '8. Availability & Maintenance' },
  { id: 'tos-9', heading: '9. Subscription & Seats' },
  { id: 'tos-10', heading: '10. Suspension & Termination' },
  { id: 'tos-11', heading: '11. Disclaimers & Liability' },
  { id: 'tos-12', heading: '12. Changes to Terms' },
  { id: 'tos-13', heading: '13. Governing Law' },
  { id: 'tos-14', heading: '14. Contact' },
];

export function TermsOfServicePage() {
  return (
    <LegalPageLayout
      title="Terms of Service"
      lastUpdated={LAST_UPDATED}
      badge="Terms & Governance Agreement"
      tocItems={TOS_TOC}
    >
      {/* Lead paragraph — matches PrivacyPolicyPage's rule-not-card intro. */}
      <div className="border-l-2 border-primary pb-8 pl-4 sm:pl-5">
        <p className="text-textSecondary leading-relaxed text-sm sm:text-[15px]">
          These Terms govern your use of the project management and academic workflow portal
          (the “portal”) operated by Poojan Hareshkumar Patel, a sole proprietorship trading as
          ColabHub (“ColabHub,” “we,” “us,” or “our”), for participating institutions and
          universities. By accessing or using the portal, you agree to these Terms and our{' '}
          <Link
            to="/privacy"
            className="underline hover:text-text font-medium text-primary"
          >
            Privacy Policy
          </Link>
          .
        </p>
      </div>

      <LegalSection id="tos-1" heading="1. Who we are" icon={Building2}>
        <p>
          ColabHub is the trading name of Poojan Hareshkumar Patel, a sole proprietorship based in
          Mehsana district, Gujarat, India. References to “we,” “us,” “our,” or “ColabHub” in these
          Terms mean Poojan Hareshkumar Patel, trading as ColabHub, unless the context requires
          otherwise. ColabHub operates and maintains the portal and licenses it to participating
          institutions and their authorized users under these Terms.
        </p>
      </LegalSection>

      <LegalSection id="tos-2" heading="2. Eligibility and institutional participation" icon={UserCheck}>
        <p>
          Access is available to users who are authorized by a participating institution, including
          eligible students, faculty, coordinators, institute-admins, administrators, and other
          approved users. Eligibility may be determined through institutional records, approved
          email domains, allowlists, enrollment information, or administrator approval.
        </p>
        <p>
          Participating institutions and universities are customers of the portal. They are not the
          owner or operator of the portal — ColabHub is.
        </p>
      </LegalSection>

      <LegalSection id="tos-3" heading="3. Acceptable use" icon={CheckCircle2}>
        <p>
          You agree to use the portal lawfully and only for its intended academic and administrative
          purposes. You must not:
        </p>
        <ul className="list-disc pl-5 space-y-2">
          <li>Share your account or authenticate on behalf of another person.</li>
          <li>Access accounts, records, projects, or files without authorization.</li>
          <li>Upload content that is unlawful, malicious, infringing, deceptive, or harmful.</li>
          <li>Submit academic work that you do not have the right to submit.</li>
          <li>Attempt to bypass access controls, interfere with the service, or abuse its APIs.</li>
          <li>Use automated tools to scrape, overload, or improperly extract portal data.</li>
          <li>Use the portal to distribute malware, spam, or unauthorized communications.</li>
        </ul>
        <p>Further restrictions on how you may use the portal itself are set out below.</p>
      </LegalSection>

      <LegalSection id="tos-4" heading="4. Our platform and intellectual property" icon={Copyright}>
        <p>
          The portal’s source code, user interface and visual design, database architecture and
          schema, features and functionality, and all website and in-product text (other than
          content you submit) are the exclusive property of ColabHub or our licensors, and are
          protected by copyright, trademark, trade secret, and other intellectual property laws.
          Nothing in these Terms transfers any ownership in the portal to you or your institution.
        </p>
        <p>
          Subject to your and your institution’s compliance with these Terms and payment of
          applicable fees, we grant you a limited, non-exclusive, non-transferable, revocable
          license to access and use the portal for its intended academic and administrative
          purposes for as long as your institution’s subscription remains active. You are licensed
          to use the portal — you are not purchasing it, and you do not acquire any ownership
          interest in the underlying software, however you access or pay for it.
        </p>
        <p>
          You must not decompile, disassemble, reverse-engineer, or otherwise attempt to derive the
          portal’s source code, nor modify, adapt, or create derivative works based on the portal,
          except where applicable law gives you a non-waivable right to do so. You must not use
          bots, scrapers, crawlers, or other automated means to extract data from the portal beyond
          normal interactive use, and must not use the portal, its output, or any data obtained from
          it to train, fine-tune, or evaluate any machine learning or artificial intelligence model,
          except with our prior written permission.
        </p>
        <p>
          If you send us feedback, suggestions, or feature requests, you agree that we may use,
          modify, and incorporate them into the portal for any purpose, without any obligation,
          attribution, or compensation to you.
        </p>
      </LegalSection>

      <LegalSection id="tos-5" heading="5. Your content and intellectual property" icon={FileCode}>
        <p>
          Users retain ownership of the work, reports, code, documents, and other content they
          submit (“your content”), subject to any rights held by their group members, collaborators,
          sponsors, or other parties.
        </p>
        <p>
          The participating institution retains rights in submitted work and academic records
          according to its academic, research, assessment, and intellectual-property policies.
        </p>
        <p>
          By submitting content through the portal, you grant ColabHub a worldwide, royalty-free,
          non-exclusive license to host, store, process, display, transmit, back up, and otherwise
          operate the portal and provide the requested services to your institution. This license is
          limited to operating the portal, does not transfer ownership of your content to ColabHub,
          and ends when your content is deleted from the portal, except for backup copies retained
          for a reasonable period consistent with our retention practices.
        </p>
      </LegalSection>

      <LegalSection id="tos-6" heading="6. Assessments and academic records" icon={GraduationCap}>
        <p>
          The portal provides workflow, communication, submission, assessment, and record-keeping
          functionality. Grades, evaluations, approvals, and academic decisions remain subject to
          the participating institution's applicable policies and authorized decision-makers.
        </p>
        <p>
          Portal records do not by themselves constitute a final academic transcript, degree
          determination, or institutional decision unless formally adopted by the participating
          institution.
        </p>
      </LegalSection>

      <LegalSection id="tos-7" heading="7. Google Calendar integration" icon={Calendar}>
        <p>
          Connecting Google Calendar is required during onboarding for student, faculty,
          coordinator, and admin accounts, and is authorized through its own separate consent
          process. Once connected, the portal may create, update, and delete events
          associated with meetings scheduled through the portal. Because Calendar synchronization is
          integral to the meetings feature, the portal does not provide a separate disconnect
          control; users may revoke the portal's access at any time through their Google Account
          settings.
        </p>
      </LegalSection>

      <LegalSection id="tos-8" heading="8. Availability and maintenance" icon={Activity}>
        <p>
          Planned maintenance may temporarily interrupt service availability. The portal may also
          be unavailable or degraded due to upgrades, security incidents, third-party service
          failures, network conditions, or events outside our reasonable control.
        </p>
      </LegalSection>

      <LegalSection id="tos-9" heading="9. Subscription, billing, and account seats" icon={CreditCard}>
        <p>
          Paid institute subscriptions are billed monthly in advance through Razorpay, using the
          payment methods Razorpay supports for your institute (including UPI, cards, net banking,
          and Autopay mandates), plus applicable GST. Subscriptions renew automatically at the start
          of each cycle unless cancelled beforehand under the{' '}
          <Link to="/cancellation" className="underline hover:text-text font-medium text-primary">
            Cancellation Policy
          </Link>
          .
        </p>
        <p>
          If a scheduled charge fails, access continues for a two-day grace period, during which the
          institute-admin is asked to update the payment method from the billing portal. Access is
          locked if payment is not received within that grace period.
        </p>
        <p>
          Standard-tier subscriptions include up to 3,000 active user seats for the subscribing
          institute. Institutes anticipating higher enrollment must request the Institution tier
          before onboarding. Seats are for the exclusive use of the individual to whom they are
          assigned — accounts may not be shared, and each user may hold only one account (see
          Acceptable Use above). If your institute’s enrollment later requires a different tier,
          contact us to arrange the change; tier changes take effect from your institute’s next
          billing cycle and are not applied retroactively or prorated against the current cycle.
        </p>
        <p>
          All payments are non-refundable except as described in the{' '}
          <Link to="/refund" className="underline hover:text-text font-medium text-primary">
            Refund Policy
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection id="tos-10" heading="10. Suspension and termination" icon={AlertTriangle}>
        <p>
          We may suspend or terminate your access immediately if you violate these Terms, misuse
          the portal, create a security or legal risk, lose institutional eligibility, or if your
          institution requests that your access be removed.
        </p>
        <p>
          You may stop using the portal at any time. Institute subscriptions are cancelled at cycle
          end under the{' '}
          <Link to="/cancellation" className="underline hover:text-text font-medium text-primary">
            Cancellation Policy
          </Link>
          . Suspension or termination may remove access to active portal features. After a
          subscription ends we keep academic records for one month. Restore and export during that
          hold are request-and-approve — not self-serve pay or a billing-page download. After the
          hold we remove academic data as described in the{' '}
          <Link to="/privacy" className="underline hover:text-text font-medium text-primary">
            Privacy Policy
          </Link>
          . Issued invoices remain on file.
        </p>
      </LegalSection>

      <LegalSection id="tos-11" heading="11. Disclaimers and limitation of liability" icon={ShieldAlert}>
        <p>
          To the extent permitted by law, the portal is provided on an “as available” and “as is”
          basis. We do not guarantee that the portal will be uninterrupted, error-free, or suitable
          for every purpose, and we do not provide service-level credits or other compensation for
          downtime unless we separately agree to do so in writing.
        </p>
        <p>
          To the extent permitted by law, ColabHub will not be liable for indirect, incidental,
          special, consequential, exemplary, or punitive losses arising from use of, or inability
          to use, the portal, even if advised of the possibility of such losses.
        </p>
        <p>
          To the extent permitted by law, ColabHub’s total liability to your institution arising out
          of or relating to these Terms or the portal, however arising, will not exceed the fees
          your institution actually paid us in the 12 months preceding the event giving rise to the
          claim. For individual users who do not pay us directly for access (such as students,
          faculty, coordinators, and other institution-affiliated users), our total liability to you
          will not exceed ₹5,000. Nothing in these Terms excludes or limits liability that cannot
          legally be excluded or limited, including liability for fraud or willful misconduct.
        </p>
      </LegalSection>

      <LegalSection id="tos-12" heading="12. Changes to these Terms" icon={FileEdit}>
        <p>
          We may update these Terms from time to time. The “Last updated” date identifies the
          current version. Where appropriate, material changes may be communicated through the
          portal or another reasonable method. Continued use after the effective date of updated
          Terms constitutes acceptance of the revised Terms.
        </p>
      </LegalSection>

      <LegalSection id="tos-13" heading="13. Governing law" icon={Scale}>
        <p>
          These Terms are governed by the laws of India, without regard to conflict-of-law rules.
          Courts at Mehsana, Gujarat, India have exclusive jurisdiction over any dispute arising out
          of or relating to these Terms or the portal, and you consent to that jurisdiction.
        </p>
      </LegalSection>

      <LegalSection id="tos-14" heading="14. Contact" icon={Mail}>
        <p>
          Questions about these Terms may be sent to{' '}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="underline hover:text-text font-medium text-primary"
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>
        <p className="text-xs text-textSecondary">We aim to respond within 2 business days.</p>
      </LegalSection>
    </LegalPageLayout>
  );
}
