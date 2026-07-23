import { LegalPageLayout, LegalSection, TocItem } from './LegalPageLayout';
import { useInstituteInfo } from './useInstituteInfo';
import {
  Shield,
  Calendar,
  Database,
  FileText,
  Server,
  Lock,
  Key,
  ShieldCheck,
  Mail,
  Activity,
  Clock,
  Globe,
  UserCheck,
} from 'lucide-react';

const LAST_UPDATED = 'July 23, 2026';
const CONTACT_EMAIL = 'support@colabhub.in';

const PRIVACY_TOC: TocItem[] = [
  { id: 'sec-1', heading: '1. Google Sign-In' },
  { id: 'sec-2', heading: '2. Google Calendar' },
  { id: 'sec-3', heading: '3. Information Collected' },
  { id: 'sec-4', heading: '4. Data Usage' },
  { id: 'sec-5', heading: '5. Storage & Cloud' },
  { id: 'sec-6', heading: '6. OAuth Credentials' },
  { id: 'sec-7', heading: '7. Tokens & Cookies' },
  { id: 'sec-8', heading: '8. Security Safeguards' },
  { id: 'sec-9', heading: '9. Email Notifications' },
  { id: 'sec-10', heading: '10. Audit Logging' },
  { id: 'sec-11', heading: '11. Data Retention' },
  { id: 'sec-12', heading: '12. Service Providers' },
  { id: 'sec-13', heading: '13. Rights & Contact' },
];

export function PrivacyPolicyPage() {
  const { instituteName } = useInstituteInfo();

  return (
    <LegalPageLayout
      title="Privacy Policy"
      lastUpdated={LAST_UPDATED}
      badge="Privacy & Data Governance"
      tocItems={PRIVACY_TOC}
    >
      <div className="rounded-3xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800/80 p-6 sm:p-8 shadow-sm backdrop-blur-md">
        <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-sm sm:text-[15px]">
          This portal is operated and maintained by Poojan Patel for participating educational
          institutions, including <strong className="text-slate-900 dark:text-white font-semibold">{instituteName}</strong>. This Privacy Policy explains what information we
          collect, how we use it, where it is stored, and the choices available to users.
        </p>
      </div>

      <LegalSection id="sec-1" heading="1. Google Sign-In" icon={Shield}>
        <p>
          When you sign in with Google, we receive your name, email address, profile information,
          and Google account identifier. We use this information to authenticate you, create or
          identify your portal account, determine eligibility, assign the appropriate role, and
          provide portal functionality. We do not receive your Google password.
        </p>
        <p>
          Google Sign-In uses OAuth 2.0. By continuing through Google's consent screen, you
          authorize the portal to receive the information described above for authentication and
          account management.
        </p>
      </LegalSection>

      <LegalSection id="sec-2" heading="2. Google Calendar access" icon={Calendar}>
        <p>
          Connecting Google Calendar is a required part of onboarding for student, faculty,
          coordinator, and admin accounts, since it is how the portal schedules and synchronizes
          meetings between project members and faculty. Calendar access is authorized through
          its own separate OAuth consent process. The portal requests the{' '}
          <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-xs text-amber-700 dark:text-amber-400">
            https://www.googleapis.com/auth/calendar.events
          </code>{' '}
          scope — nothing broader.
        </p>
        <p>
          This permission allows the portal to create, update, and delete calendar events created
          for meetings scheduled through the portal. The portal does not read or list unrelated
          calendar events, use Google Calendar data for advertising, analytics, or profiling, sell
          Google data, or share Google data except as necessary to provide the calendar service you
          requested.
        </p>
        <p>
          Each user connects their own calendar through Google's OAuth 2.0 authorization-code flow.
          The portal does not use service accounts or domain-wide delegation. Google OAuth client
          credentials are stored only on the backend.
        </p>
        <p>
          To disconnect Calendar, use the Calendar settings in the portal. The portal then deletes
          the stored Calendar OAuth credentials associated with your account. You may also revoke
          the portal's access from your Google Account security settings. Revoking access through
          Google may invalidate the authorization immediately.
        </p>
        <p>
          Our use and transfer of information received from Google APIs adheres to the Google API
          Services User Data Policy, including the Limited Use requirements.
        </p>
      </LegalSection>

      <LegalSection id="sec-3" heading="3. Information we collect" icon={Database}>
        <ul className="list-disc pl-5 space-y-2">
          <li>Account information such as name, email address, role, and institution eligibility.</li>
          <li>Academic information such as department, batch, enrollment, group, and project details.</li>
          <li>Submitted content such as reports, presentations, links, remarks, and meeting documents.</li>
          <li>Meeting schedules, attendance, reschedule requests, and portal-created Calendar event references.</li>
          <li>Grades, assessments, evaluations, and related academic records.</li>
          <li>Uploaded faculty signature images where applicable.</li>
          <li>Technical, security, audit, and diagnostic information needed to operate the portal.</li>
        </ul>
      </LegalSection>

      <LegalSection id="sec-4" heading="4. How we use information" icon={FileText}>
        <p>
          We use information to authenticate users, manage eligibility and access permissions,
          administer projects and assessments, coordinate meetings, synchronize portal-created
          meetings with connected calendars, send transactional notifications, maintain security,
          investigate misuse, produce audit records, and satisfy institutional record-keeping
          requirements.
        </p>
        <p>
          Google user data is never sold, never used for advertising, never used for profiling, and
          never shared except as required to provide the requested service.
        </p>
      </LegalSection>

      <LegalSection id="sec-5" heading="5. Where information is stored" icon={Server}>
        <p>
          Structured information, including account records, project data, academic records,
          meeting data, audit records, and encrypted Calendar credentials, is stored in MongoDB
          Atlas.
        </p>
        <p>
          Uploaded files, including reports, meeting documents, and signature images, are stored in
          Cloudflare R2. Access to stored files is controlled through the portal's backend rather
          than being directly exposed to unauthorized users.
        </p>
      </LegalSection>

      <LegalSection id="sec-6" heading="6. OAuth credential storage" icon={Lock}>
        <p>
          Google Calendar access and refresh tokens are stored in MongoDB only after
          industry-standard authenticated encryption using server-side encryption keys. Refresh
          credentials are retained only while the Calendar connection remains active and are
          deleted when the connection is disconnected.
        </p>
      </LegalSection>

      <LegalSection id="sec-7" heading="7. Sessions, tokens, and cookies" icon={Key}>
        <p>
          The portal uses signed JSON Web Tokens for authentication. Access and refresh tokens are
          stored by the web application in browser storage and sent to the backend using
          authorization headers. The application does not currently use authentication cookies or
          advertising cookies.
        </p>
        <p>
          Browser storage may also contain functional session preferences needed to maintain a
          user's selected session. Users should protect access to their devices and browsers.
        </p>
      </LegalSection>

      <LegalSection id="sec-8" heading="8. Security" icon={ShieldCheck}>
        <p>
          We use HTTPS for network communications, authenticated backend access, role-based
          authorization, least-privilege access controls, signed authentication tokens, encrypted
          storage for sensitive OAuth credentials, input validation, and backend audit logging.
          Access to MongoDB Atlas, Cloudflare R2, and other administrative systems is restricted to
          authorized backend or operational personnel.
        </p>
        <p>
          No method of transmission or storage is completely secure. We therefore cannot guarantee
          absolute security, but we maintain reasonable technical and organizational safeguards
          appropriate to the portal's operation.
        </p>
      </LegalSection>

      <LegalSection id="sec-9" heading="9. Transactional emails and notifications" icon={Mail}>
        <p>
          The portal may send transactional emails for actionable or deadline-related events, such
          as application decisions, meeting changes, reminders, and grade releases. Depending on
          the deployment configuration, email delivery may be provided by Resend. The portal does
          not send marketing emails.
        </p>
      </LegalSection>

      <LegalSection id="sec-10" heading="10. Audit logging" icon={Activity}>
        <p>
          Security-relevant and administrative actions are recorded in internal audit logs. These
          records may include the acting account, action, affected entity, timestamp, and relevant
          before-and-after information. Audit logs are used for accountability, troubleshooting,
          security investigations, and institutional administration.
        </p>
      </LegalSection>

      <LegalSection id="sec-11" heading="11. Retention" icon={Clock}>
        <p>
          Academic records, including projects, submissions, evaluations, grades, and meeting records,
          may be retained according to the participating institution's academic and record-keeping
          requirements.
        </p>
        <p>
          Account data is retained while the account is active or while it is needed to provide the
          service, maintain security, or satisfy legitimate institutional requirements. Stored Google
          Calendar OAuth access and refresh credentials associated with Calendar synchronization are
          deleted from the portal when the Calendar connection is disconnected. Users may request
          deletion of personal information where legally permissible and where deletion does not
          conflict with academic, legal, security, or contractual requirements.
        </p>
      </LegalSection>

      <LegalSection id="sec-12" heading="12. Service providers" icon={Globe}>
        <p>We may use the following service providers to operate the portal:</p>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>Google</strong> for authentication and Calendar integration.</li>
          <li><strong>Vercel</strong> for web application hosting.</li>
          <li><strong>Render</strong> for backend API hosting.</li>
          <li><strong>MongoDB Atlas</strong> for database hosting.</li>
          <li><strong>Cloudflare R2</strong> for uploaded file storage.</li>
          <li><strong>Resend</strong>, where enabled, for transactional email delivery.</li>
        </ul>
      </LegalSection>

      <LegalSection id="sec-13" heading="13. User rights and contact" icon={UserCheck}>
        <p>
          Subject to applicable law and institutional requirements, users may request access to,
          correction of, or deletion of their personal information. Requests should include enough
          information for us to verify the request and identify the relevant account or records.
        </p>
        <p>
          Questions, privacy requests, and concerns may be sent to{' '}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="underline hover:text-slate-900 dark:hover:text-white font-medium text-amber-700 dark:text-amber-400"
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>
        <p className="text-xs text-slate-400">Response target: within a reasonable time.</p>
      </LegalSection>
    </LegalPageLayout>
  );
}