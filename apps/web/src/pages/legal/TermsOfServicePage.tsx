import { Link } from 'react-router-dom';
import { LegalPageLayout, LegalSection } from './LegalPageLayout';
import { useInstituteInfo } from './useInstituteInfo';

const LAST_UPDATED = 'July 16, 2026';
const CONTACT_EMAIL = 'hello@poojanhp.com';

export function TermsOfServicePage() {
  const { instituteName } = useInstituteInfo();

  return (
    <LegalPageLayout title="Terms of Service" lastUpdated={LAST_UPDATED}>
      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
        These Terms govern your use of the project management and academic workflow portal operated
        and maintained by Poojan Patel for participating educational institutions, including{' '}
        {instituteName}. By accessing or using the portal, you agree to these Terms and our{' '}
        <Link
          to="/privacy"
          className="underline hover:text-slate-900 dark:hover:text-white"
        >
          Privacy Policy
        </Link>
        .
      </p>

      <LegalSection heading="1. Eligibility and institutional participation">
        <p>
          Access is available to users who are authorized by a participating institution, including
          eligible students, faculty, coordinators, administrators, and other approved users.
          Eligibility may be determined through institutional records, approved email domains,
          allowlists, enrollment information, or administrator approval.
        </p>
        <p>
          {instituteName} is a participating institution and customer of the portal. It is not the
          owner or operator of the portal. The portal is operated and maintained by Poojan Patel.
        </p>
      </LegalSection>

      <LegalSection heading="2. Acceptable use">
        <p>You agree to use the portal lawfully and only for its intended academic and administrative purposes. You must not:</p>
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

      <LegalSection heading="3. User content and intellectual property">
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

      <LegalSection heading="4. Assessments and academic records">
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

      <LegalSection heading="5. Google Calendar integration">
        <p>
          Google Calendar integration is optional and requires the user's separate authorization.
          When enabled, the portal may create, update, and delete events associated with meetings
          scheduled through the portal. Users may disconnect Calendar from the portal or revoke
          access through their Google Account.
        </p>
      </LegalSection>

      <LegalSection heading="6. Availability and maintenance">
        <p>
          We work to maintain reliable access to the portal, but the service may be unavailable or
          degraded because of maintenance, upgrades, outages, security incidents, third-party
          service failures, network conditions, or events outside our reasonable control.
        </p>
        <p>
          We may modify, suspend, or discontinue features when reasonably necessary for maintenance,
          security, legal compliance, or service improvements. We may provide advance notice where
          practical.
        </p>
      </LegalSection>

      <LegalSection heading="7. Suspension and termination">
        <p>
          Access may be suspended or terminated if you violate these Terms, misuse the portal,
          create a security risk, lose institutional eligibility, or if the participating
          institution requests that access be removed.
        </p>
        <p>
          You may stop using the portal at any time. Suspension or termination may remove access to
          active portal features, but submitted academic records may be retained according to the
          participating institution's requirements and the Privacy Policy.
        </p>
      </LegalSection>

      <LegalSection heading="8. Disclaimers and limitation of liability">
        <p>
          To the extent permitted by law, the portal is provided on an “as available” and “as is”
          basis. We do not guarantee that the portal will be uninterrupted, error-free, or suitable
          for every purpose.
        </p>
        <p>
          To the extent permitted by law, Poojan Patel will not be liable for indirect,
          incidental, special, consequential, exemplary, or punitive losses arising from use of,
          or inability to use, the portal. Nothing in these Terms excludes liability that cannot
          legally be excluded or limited.
        </p>
      </LegalSection>

      <LegalSection heading="9. Changes to these Terms">
        <p>
          We may update these Terms from time to time. The “Last updated” date identifies the
          current version. Where appropriate, material changes may be communicated through the
          portal or another reasonable method. Continued use after the effective date of updated
          Terms constitutes acceptance of the revised Terms.
        </p>
      </LegalSection>

      <LegalSection heading="10. Governing law">
        <p>
          These Terms are governed by the laws of India, without regard to conflict-of-law rules.
          Any dispute will be subject to the jurisdiction of the courts competent under applicable
          Indian law.
        </p>
      </LegalSection>

      <LegalSection heading="11. Contact">
        <p>
          Questions about these Terms may be sent to{' '}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="underline hover:text-slate-900 dark:hover:text-white"
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </LegalSection>
    </LegalPageLayout>
  );
}