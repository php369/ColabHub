import { Link } from 'react-router-dom';
import { LegalPageLayout, LegalSection, TocItem } from './LegalPageLayout';
import { useParticipatingInstitutes } from './useParticipatingInstitutes';
import { ParticipatingInstitutesText, ParticipationCustomerBlurb } from './ParticipatingInstitutesText';
import {
  UserCheck,
  CheckCircle2,
  FileCode,
  GraduationCap,
  Calendar,
  Activity,
  AlertTriangle,
  ShieldAlert,
  FileEdit,
  Scale,
  Mail,
} from 'lucide-react';

const LAST_UPDATED = 'August 20, 2026';
const CONTACT_EMAIL = 'support@colabhub.in';

const TOS_TOC: TocItem[] = [
  { id: 'tos-1', heading: '1. Eligibility & Participation' },
  { id: 'tos-2', heading: '2. Acceptable Use' },
  { id: 'tos-3', heading: '3. Intellectual Property' },
  { id: 'tos-4', heading: '4. Academic Records' },
  { id: 'tos-5', heading: '5. Google Calendar' },
  { id: 'tos-6', heading: '6. Availability & Maintenance' },
  { id: 'tos-7', heading: '7. Suspension & Termination' },
  { id: 'tos-8', heading: '8. Disclaimers & Liability' },
  { id: 'tos-9', heading: '9. Changes to Terms' },
  { id: 'tos-10', heading: '10. Governing Law' },
  { id: 'tos-11', heading: '11. Contact' },
];

export function TermsOfServicePage() {
  const { participatingInstitutes, isLoading } = useParticipatingInstitutes();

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
          These Terms govern your use of the project management and academic workflow portal operated
          and maintained by Poojan Patel through ColabHub for participating educational institutions,
          including{' '}
          <ParticipatingInstitutesText institutes={participatingInstitutes} isLoading={isLoading} />
          . By accessing or using the portal, you agree to these Terms and our{' '}
          <Link
            to="/privacy"
            className="underline hover:text-text font-medium text-primary"
          >
            Privacy Policy
          </Link>
          .
        </p>
      </div>

      <LegalSection id="tos-1" heading="1. Eligibility and institutional participation" icon={UserCheck}>
        <p>
          Access is available to users who are authorized by a participating institution, including
          eligible students, faculty, coordinators, institute-admins, administrators, and other
          approved users. Eligibility may be determined through institutional records, approved
          email domains, allowlists, enrollment information, or administrator approval.
        </p>
        <ParticipationCustomerBlurb institutes={participatingInstitutes} isLoading={isLoading} />
      </LegalSection>

      <LegalSection id="tos-2" heading="2. Acceptable use" icon={CheckCircle2}>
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
      </LegalSection>

      <LegalSection id="tos-3" heading="3. User content and intellectual property" icon={FileCode}>
        <p>
          Users retain ownership of the work, reports, code, documents, and other content they
          submit, subject to any rights held by their group members, collaborators, sponsors, or
          other parties.
        </p>
        <p>
          The participating institution retains rights in submitted work and academic records
          according to its academic, research, assessment, and intellectual-property policies.
        </p>
        <p>
          By submitting content through the portal, you grant the portal operator only the limited,
          non-exclusive rights necessary to host, store, process, display, transmit, back up, and
          otherwise operate the portal and provide requested services to the participating
          institution. This permission does not transfer ownership of your work to the portal
          operator.
        </p>
      </LegalSection>

      <LegalSection id="tos-4" heading="4. Assessments and academic records" icon={GraduationCap}>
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

      <LegalSection id="tos-5" heading="5. Google Calendar integration" icon={Calendar}>
        <p>
          Connecting Google Calendar is required during onboarding for student, faculty,
          coordinator, and admin accounts, and is authorized through its own separate consent
          process. Once connected, the portal may create, update, and delete events
          associated with meetings scheduled through the portal. Users may disconnect Calendar
          from the portal or revoke access through their Google Account at any time.
        </p>
      </LegalSection>

      <LegalSection id="tos-6" heading="6. Availability and maintenance" icon={Activity}>
        <p>
          Planned maintenance may temporarily interrupt service availability. The portal may also
          be unavailable or degraded due to upgrades, security incidents, third-party service
          failures, network conditions, or events outside our reasonable control.
        </p>
      </LegalSection>

      <LegalSection id="tos-7" heading="7. Suspension and termination" icon={AlertTriangle}>
        <p>
          Access may be suspended or terminated if you violate these Terms, misuse the portal,
          create a security risk, lose institutional eligibility, or if the participating
          institution requests that access be removed.
        </p>
        <p>
          You may stop using the portal at any time. Institute subscriptions are cancelled at cycle
          end under the{' '}
          <Link to="/cancellation" className="underline hover:text-text font-medium text-primary">
            Cancellation Policy
          </Link>
          ; charges are covered by the{' '}
          <Link to="/refund" className="underline hover:text-text font-medium text-primary">
            Refund Policy
          </Link>
          . Suspension or termination may remove access to active portal features. After a
          subscription ends we keep academic records for one month. Restore and export during that
          hold are request-and-approve — not self-serve pay or a billing-page download. After the
          hold we remove academic data as described in the Privacy Policy. Issued invoices remain
          on file.
        </p>
        <p>
          Paid institutes are billed monthly through Razorpay. Access is locked after the two-day
          payment grace or at cycle end after a scheduled cancel. During a scheduled cancel, the
          institute-admin can keep the subscription by adding a payment method; that authorizes
          Autopay for the next cycle and does not charge the plan amount today. After lockout there
          is no self-serve checkout.
        </p>
      </LegalSection>

      <LegalSection id="tos-8" heading="8. Disclaimers and limitation of liability" icon={ShieldAlert}>
        <p>
          To the extent permitted by law, the portal is provided on an “as available” and “as is”
          basis. We do not guarantee that the portal will be uninterrupted, error-free, or suitable
          for every purpose.
        </p>
        <p>
          To the extent permitted by law, Poojan Patel will not be liable for indirect, incidental,
          special, consequential, exemplary, or punitive losses arising from use of, or inability
          to use, the portal. Nothing in these Terms excludes liability that cannot legally be
          excluded or limited.
        </p>
      </LegalSection>

      <LegalSection id="tos-9" heading="9. Changes to these Terms" icon={FileEdit}>
        <p>
          We may update these Terms from time to time. The “Last updated” date identifies the
          current version. Where appropriate, material changes may be communicated through the
          portal or another reasonable method. Continued use after the effective date of updated
          Terms constitutes acceptance of the revised Terms.
        </p>
      </LegalSection>

      <LegalSection id="tos-10" heading="10. Governing law" icon={Scale}>
        <p>
          These Terms are governed by the laws of India, without regard to conflict-of-law rules.
          Any dispute will be subject to the jurisdiction of the courts competent under applicable
          Indian law.
        </p>
      </LegalSection>

      <LegalSection id="tos-11" heading="11. Contact" icon={Mail}>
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
        <p className="text-xs text-textSecondary">Response target: within a reasonable time.</p>
      </LegalSection>
    </LegalPageLayout>
  );
}