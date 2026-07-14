import { Link } from 'react-router-dom';
import { LegalPageLayout, LegalSection } from './LegalPageLayout';
import { useInstituteInfo } from './useInstituteInfo';

const LAST_UPDATED = 'July 14, 2026';

export function TermsOfServicePage() {
  const { instituteName, supportEmail } = useInstituteInfo();

  return (
    <LegalPageLayout title="Terms of Service" lastUpdated={LAST_UPDATED}>
      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
        These Terms govern your use of this project management portal, operated by {instituteName}.
        By signing in, you agree to these Terms and to our{' '}
        <Link to="/privacy" className="underline hover:text-slate-900 dark:hover:text-white">Privacy Policy</Link>.
      </p>

      <LegalSection heading="1. Eligibility">
        <p>
          This portal is available only to members of {instituteName} — students, faculty,
          coordinators, and staff with an authorized university Google account, or an account
          explicitly allowlisted by an administrator. Access is provisioned via your institution's
          enrollment or eligibility records.
        </p>
      </LegalSection>

      <LegalSection heading="2. Acceptable use">
        <p>You agree to use the portal only for its intended academic purpose. You must not:</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>Share your account or sign in on another person's behalf.</li>
          <li>Upload content you do not have the right to submit, or that infringes another party's rights.</li>
          <li>Attempt to access data, projects, or accounts that are not yours or assigned to you.</li>
          <li>Interfere with the portal's normal operation, including automated scraping or abuse of its APIs.</li>
          <li>Submit false, misleading, or plagiarized academic work through the portal.</li>
        </ul>
      </LegalSection>

      <LegalSection heading="3. Intellectual property">
        <p>
          Project work, reports, and code you submit remain your intellectual property (or your
          group's, jointly), subject to your institution's own academic and research policies. By
          submitting work through the portal, you grant {instituteName} the right to store, display,
          and use it for evaluation, mentorship, and internal academic record-keeping.
        </p>
      </LegalSection>

      <LegalSection heading="4. Grading and evaluation">
        <p>
          Grades, marks, and evaluations recorded through the portal are provisional until formally
          released by faculty or, where applicable, external panel review. The portal is a
          record-keeping and workflow tool — it does not itself constitute your institution's final
          academic transcript.
        </p>
      </LegalSection>

      <LegalSection heading="5. Termination">
        <p>
          Access may be suspended or terminated if you violate these Terms, if your enrollment or
          employment with {instituteName} ends, or at your institution's discretion. You may lose
          access to project data upon termination, though academic records already submitted remain
          part of your institution's record-keeping per our Privacy Policy.
        </p>
      </LegalSection>

      <LegalSection heading="6. Availability and liability">
        <p>
          The portal is provided "as is." While we take reasonable measures to keep it available and
          your data safe, we do not guarantee uninterrupted availability and are not liable for
          indirect or consequential loss arising from its use, to the extent permitted by law.
        </p>
      </LegalSection>

      <LegalSection heading="7. Changes to these Terms">
        <p>
          We may update these Terms from time to time; the "Last updated" date above reflects the
          most recent revision. Continued use of the portal after a change constitutes acceptance of
          the updated Terms.
        </p>
      </LegalSection>

      <LegalSection heading="8. Governing law">
        <p>These Terms are governed by the laws of India.</p>
      </LegalSection>

      <LegalSection heading="9. Contact">
        <p>
          Questions about these Terms can be directed to{' '}
          {supportEmail ? (
            <a href={`mailto:${supportEmail}`} className="underline hover:text-slate-900 dark:hover:text-white">
              {supportEmail}
            </a>
          ) : (
            'your institution’s project coordinator'
          )}
          .
        </p>
      </LegalSection>
    </LegalPageLayout>
  );
}
