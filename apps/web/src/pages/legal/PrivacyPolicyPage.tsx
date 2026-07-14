import { LegalPageLayout, LegalSection } from './LegalPageLayout';
import { useInstituteInfo } from './useInstituteInfo';

const LAST_UPDATED = 'July 14, 2026';

export function PrivacyPolicyPage() {
  const { instituteName, supportEmail } = useInstituteInfo();
  const contact = supportEmail || 'your institution’s project coordinator';

  return (
    <LegalPageLayout title="Privacy Policy" lastUpdated={LAST_UPDATED}>
      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
        This portal is operated by {instituteName} to manage student projects, mentorship, and
        assessment. This page explains what data we collect, why, where it lives, and how you can
        exercise your rights over it.
      </p>

      <LegalSection heading="1. Information we receive from Google Sign-In">
        <p>
          When you sign in with Google, we receive your <strong>name</strong>, <strong>email
          address</strong>, and <strong>profile picture</strong> from Google's OAuth service. We use
          this to create and identify your account, match you against your institution's eligibility
          records, and personalize the portal. We never receive your Google password.
        </p>
      </LegalSection>

      <LegalSection heading="2. Google Calendar access (optional)">
        <p>
          If you choose to connect Google Calendar from Settings, a separate consent screen asks for
          permission to create, update, and delete calendar events for meetings scheduled through the
          portal. This scope is used <strong>only</strong> for portal meetings — we never read, list,
          or modify any other event on your calendar. You can disconnect this access at any time from
          Settings, or by revoking it directly in your Google Account permissions.
        </p>
      </LegalSection>

      <LegalSection heading="3. Other information we collect">
        <ul className="list-disc pl-5 space-y-2">
          <li>Academic details relevant to your project: department, batch year, group membership, and project assignments.</li>
          <li>Content you submit: project reports, presentations, GitHub links, minutes-of-meeting PDFs, and remarks.</li>
          <li>Meeting records: schedules, attendance, and reschedule requests.</li>
          <li>Grades and evaluation data entered by faculty.</li>
          <li>A faculty signature image, if you are faculty and choose to upload one for MoM approvals.</li>
        </ul>
      </LegalSection>

      <LegalSection heading="4. Where your data lives">
        <p>
          Structured data (accounts, projects, grades, meeting records) is stored in MongoDB Atlas.
          Uploaded files (reports, MoM PDFs, signatures) are stored with our storage provider
          (currently Supabase Storage). Both are hosted on cloud infrastructure with access restricted
          to the portal's backend service.
        </p>
      </LegalSection>

      <LegalSection heading="5. Sessions and cookies">
        <p>
          We use signed JSON Web Tokens (JWTs) to keep you signed in, stored in your browser as a
          short-lived access token plus a longer-lived refresh token. We do not use third-party
          advertising or tracking cookies.
        </p>
      </LegalSection>

      <LegalSection heading="6. Notification emails">
        <p>
          We send email notifications for actionable or deadline-critical events (e.g. application
          decisions, meeting changes, grade releases). Low-priority updates are batched or shown
          in-app only. You are not sent marketing email of any kind.
        </p>
      </LegalSection>

      <LegalSection heading="7. Audit logging">
        <p>
          Every change made through the portal (grading, application decisions, group changes, and
          more) is recorded in an internal audit log — actor, action, and timestamp — visible to
          administrators, so accountability is traceable across the whole system.
        </p>
      </LegalSection>

      <LegalSection heading="8. Retention">
        <p>
          Academic records (projects, grades, meeting minutes) are retained for the duration of your
          enrollment and afterward as part of your institution's academic record-keeping, viewable by
          administrators in the archived-term browser. Account data is retained while your account is
          active; contact us to request deletion of data that is not otherwise required for academic
          record-keeping.
        </p>
      </LegalSection>

      <LegalSection heading="9. Third parties we share data with">
        <p>We rely on the following subprocessors, solely to operate the portal:</p>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>Google</strong> — authentication and, if you opt in, Calendar sync.</li>
          <li><strong>Vercel</strong> — hosting the web application.</li>
          <li><strong>Render</strong> — hosting the backend API.</li>
          <li><strong>MongoDB Atlas</strong> — database hosting.</li>
          <li><strong>Supabase</strong> — file storage.</li>
          <li><strong>Resend</strong> — transactional email delivery.</li>
        </ul>
        <p>We do not sell your data, and we do not share it with anyone else.</p>
      </LegalSection>

      <LegalSection heading="10. Your rights and contact">
        <p>
          You may request access to, correction of, or deletion of your personal data, subject to
          academic record-keeping requirements. To exercise these rights or ask a question about this
          policy, contact{' '}
          {supportEmail ? (
            <a href={`mailto:${supportEmail}`} className="underline hover:text-slate-900 dark:hover:text-white">
              {supportEmail}
            </a>
          ) : (
            contact
          )}
          .
        </p>
      </LegalSection>
    </LegalPageLayout>
  );
}
