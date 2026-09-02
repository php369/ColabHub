import { LegalPageLayout, LegalSection, TocItem } from './LegalPageLayout';
import {
  Building2,
  Users,
  Shield,
  Calendar,
  Database,
  Cookie,
  FileText,
  Server,
  Lock,
  ShieldCheck,
  Mail,
  Activity,
  Clock,
  Globe,
  UserCheck,
} from 'lucide-react';

const LAST_UPDATED = 'August 27, 2026';
const CONTACT_EMAIL = 'support@colabhub.in';
const GRIEVANCE_EMAIL = 'privacy@colabhub.in';

const PRIVACY_TOC: TocItem[] = [
  { id: 'sec-1', heading: '1. Who we are' },
  { id: 'sec-2', heading: '2. Data Roles' },
  { id: 'sec-3', heading: '3. Google Sign-In' },
  { id: 'sec-4', heading: '4. Google Calendar' },
  { id: 'sec-5', heading: '5. Information Collected' },
  { id: 'sec-6', heading: '6. Cookies & Tracking' },
  { id: 'sec-7', heading: '7. Data Usage' },
  { id: 'sec-8', heading: '8. Storage & Cloud' },
  { id: 'sec-9', heading: '9. OAuth Credentials' },
  { id: 'sec-10', heading: '10. Security Safeguards' },
  { id: 'sec-11', heading: '11. Email Notifications' },
  { id: 'sec-12', heading: '12. Audit Logging' },
  { id: 'sec-13', heading: '13. Data Retention' },
  { id: 'sec-14', heading: '14. Service Providers' },
  { id: 'sec-15', heading: '15. Rights & Grievances' },
];

export function PrivacyPolicyPage() {
  return (
    <LegalPageLayout
      title="Privacy Policy"
      lastUpdated={LAST_UPDATED}
      badge="Privacy & Data Governance"
      tocItems={PRIVACY_TOC}
    >
      {/* Lead paragraph — a quiet primary rule instead of a card, so it
          reads as the document's opening line rather than a floating box
          clashing with the hairline-divided sections below. */}
      <div className="border-l-2 border-primary pb-8 pl-4 sm:pl-5">
        <p className="text-textSecondary leading-relaxed text-sm sm:text-[15px]">
          This portal is operated and maintained by Poojan Hareshkumar Patel, a sole
          proprietorship trading as ColabHub (“ColabHub,” “we,” “us,” or “our”), for
          participating institutions and universities. This Privacy Policy explains what
          information we collect, how we use it, where it is stored, and the choices available
          to users.
        </p>
      </div>

      <LegalSection id="sec-1" heading="1. Who we are" icon={Building2}>
        <p>
          ColabHub is the trading name of Poojan Hareshkumar Patel, a sole proprietorship based
          in Mehsana district, Gujarat, India. This Privacy Policy applies to the portal and to
          the information ColabHub processes to operate it for participating institutions.
        </p>
      </LegalSection>

      <LegalSection id="sec-2" heading="2. Institution and ColabHub roles" icon={Users}>
        <p>
          Under India’s Digital Personal Data Protection Act, 2023 (“DPDP Act”) and comparable
          frameworks, your institution is the <strong>Data Fiduciary</strong> (referred to as a
          “Data Controller” under some other frameworks, such as the EU GDPR) for the personal
          data of its students, faculty, and staff submitted through the portal. Your institution
          determines why and how that data is used — for example, under its academic, assessment,
          and record-keeping policies.
        </p>
        <p>
          ColabHub acts as a <strong>Data Processor</strong>, processing that data only on your
          institution’s instructions and solely to operate the portal and provide the services
          your institution has subscribed to. We do not sell institutional data, use it for our
          own advertising, or use it outside the scope of providing the portal.
        </p>
        <p>
          For information ColabHub collects directly from you as our own customer or user — such
          as your account sign-in, billing details, or support requests — ColabHub is the Data
          Fiduciary in its own right for that information.
        </p>
      </LegalSection>

      <LegalSection id="sec-3" heading="3. Google Sign-In" icon={Shield}>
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

      <LegalSection id="sec-4" heading="4. Google Calendar access" icon={Calendar}>
        <p>
          Connecting Google Calendar is a required part of onboarding for student, faculty,
          coordinator, and admin accounts, since it is how the portal schedules and synchronizes
          meetings between project members and faculty. Calendar access is authorized through
          its own separate OAuth consent process. The portal requests the{' '}
          <code className="px-1.5 py-0.5 rounded bg-surfaceAlt font-mono text-xs text-primary">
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
          Because Calendar synchronization is essential to scheduling and updating meetings, the
          portal does not provide a separate control to disconnect it. You may revoke the portal's
          access to your Google Calendar at any time from your Google Account security settings;
          revoking access through Google takes effect immediately. The stored Calendar OAuth
          credentials associated with your account are deleted from the portal when your account is
          closed.
        </p>
        <p>
          Our use and transfer of information received from Google APIs adheres to the Google API
          Services User Data Policy, including the Limited Use requirements.
        </p>
      </LegalSection>

      <LegalSection id="sec-5" heading="5. Information we collect" icon={Database}>
        <ul className="list-disc pl-5 space-y-2">
          <li>Account information such as name, email address, role, and institution eligibility.</li>
          <li>Mobile number for onboarding SMS OTP (point of contact) and, where collected, student or faculty verification.</li>
          <li>Billing details: legal name, GSTIN, structured billing address, and reimbursement choice.</li>
          <li>Payment-method snapshots Razorpay returns after a successful charge (last4, VPA, bank name — never a full card PAN).</li>
          <li>Cloudflare Turnstile tokens on public enrollment, used only to check that a form was submitted by a person.</li>
          <li>DNS verification records (TXT challenge token and per-domain verified timestamps) when domain verification is required.</li>
          <li>Academic information such as department, batch, enrollment, group, and project details.</li>
          <li>Submitted content such as reports, presentations, links, remarks, and meeting documents.</li>
          <li>Meeting schedules, attendance, reschedule requests, and portal-created Calendar event references.</li>
          <li>Grades, assessments, evaluations, and related academic records.</li>
          <li>Uploaded faculty signature images where applicable.</li>
          <li>Technical, security, audit, and diagnostic information needed to operate the portal.</li>
        </ul>
      </LegalSection>

      <LegalSection id="sec-6" heading="6. Cookies and tracking" icon={Cookie}>
        <p>
          The portal uses signed JSON Web Tokens for authentication. Access and refresh tokens are
          stored by the web application in browser storage and sent to the backend using
          authorization headers, not authentication cookies.
        </p>
        <p>
          We use Google Analytics to understand aggregate portal usage — for example, which pages
          are visited and how often — which sets its own analytics cookies in your browser. We do
          not use these cookies for advertising or ad targeting, and we do not use third-party
          advertising, remarketing, or tracking-pixel cookies.
        </p>
        <p>
          Cloudflare Turnstile issues a short-lived verification token during public enrollment to
          confirm that a form was submitted by a person rather than a bot. This token is not used
          for tracking and is discarded after verification.
        </p>
        <p>
          Browser storage may also hold functional session preferences needed to maintain your
          selected session. Users should protect access to their own devices and browsers.
        </p>
      </LegalSection>

      <LegalSection id="sec-7" heading="7. How we use information" icon={FileText}>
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

      <LegalSection id="sec-8" heading="8. Where information is stored" icon={Server}>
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

      <LegalSection id="sec-9" heading="9. OAuth credential storage" icon={Lock}>
        <p>
          Google Calendar access and refresh tokens are stored in MongoDB only after
          industry-standard authenticated encryption using server-side encryption keys. Refresh
          credentials are retained only for as long as needed to provide Calendar synchronization
          and are deleted from the portal when your account is closed.
        </p>
      </LegalSection>

      <LegalSection id="sec-10" heading="10. Security" icon={ShieldCheck}>
        <p>
          We use HTTPS/TLS for network communications, authenticated backend access, role-based
          authorization, least-privilege access controls, signed authentication tokens, encrypted
          storage for sensitive OAuth credentials, input validation, and backend audit logging.
          Data at rest is encrypted by our infrastructure providers, MongoDB Atlas and Cloudflare
          R2. Access to MongoDB Atlas, Cloudflare R2, and other administrative systems is
          restricted to authorized backend or operational personnel.
        </p>
        <p>
          No method of transmission or storage is completely secure. We therefore cannot guarantee
          absolute security, but we maintain reasonable technical and organizational safeguards
          appropriate to the portal's operation.
        </p>
      </LegalSection>

      <LegalSection id="sec-11" heading="11. Transactional emails and notifications" icon={Mail}>
        <p>
          The portal may send transactional emails for actionable or deadline-related events, such
          as billing failures, enrollment links, and (if an institute-admin turns email on) academic
          notices. Email delivery is provided by Amazon SES. SMS one-time passwords to the institute
          point of contact are sent through MSG91 using TRAI DLT-registered templates — DLT is an
          India regulatory requirement for transactional SMS, not a company we hired. The portal
          does not send marketing emails or marketing SMS.
        </p>
      </LegalSection>

      <LegalSection id="sec-12" heading="12. Audit logging" icon={Activity}>
        <p>
          Security-relevant and administrative actions are recorded in internal audit logs. These
          records may include the acting account, action, affected entity, timestamp, and relevant
          before-and-after information. Audit logs are used for accountability, troubleshooting,
          security investigations, and institutional administration.
        </p>
      </LegalSection>

      <LegalSection id="sec-13" heading="13. Retention" icon={Clock}>
        <p>
          Academic records, including projects, submissions, evaluations, grades, and meeting records,
          may be retained according to the participating institution's academic and record-keeping
          requirements while the institute is active.
        </p>
        <p>
          If a subscription payment fails, access continues for two days. After that grace period
          (or at the end of a paid cycle after a voluntary cancellation), portal access is locked.
          Academic data is then held for one month. For the first seven days an institute-admin can
          open billing and request restore or a data export; ColabHub must approve those requests.
          There is no self-serve checkout after lockout, and no JSON dump on the billing page.
          Export, if granted, is a 48-hour window on Control Panel → Exports. After one month we
          remove academic and operational data. Issued invoices and audit records are kept. Email
          domains are released so the institution can enroll again. Academic data removed after
          that window cannot be restored.
        </p>
        <p>
          Account data is retained while the account is active or while it is needed to provide the
          service, maintain security, or satisfy legitimate institutional requirements. Stored Google
          Calendar OAuth access and refresh credentials associated with Calendar synchronization are
          deleted from the portal when your account is closed. Users may request
          deletion of personal information where legally permissible and where deletion does not
          conflict with academic, legal, security, or contractual requirements.
        </p>
      </LegalSection>

      <LegalSection id="sec-14" heading="14. Service providers" icon={Globe}>
        <p>We may use the following service providers to operate the portal:</p>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>Google</strong> for authentication and Calendar integration.</li>
          <li><strong>Razorpay</strong> for subscriptions, Autopay / eNACH / UPI / card mandates, and GST-adjacent payment records.</li>
          <li><strong>MSG91</strong> for SMS OTP to the institute point-of-contact mobile (templated transactional SMS).</li>
          <li><strong>TRAI DLT</strong> is not a vendor. India requires SMS templates on the DLT registry; MSG91 delivers through an approved header and template.</li>
          <li><strong>Amazon SES</strong> for transactional email, with Amazon SNS delivering bounce and complaint notifications.</li>
          <li><strong>Cloudflare</strong> for R2 file storage and Turnstile bot checks on public enrollment.</li>
          <li><strong>MongoDB Atlas</strong> for database hosting.</li>
          <li><strong>Google Analytics</strong> for aggregate, privacy-respecting usage analytics — not used for advertising.</li>
          <li><strong>Vercel</strong> for web application hosting.</li>
          <li><strong>Render</strong> for backend API hosting.</li>
        </ul>
      </LegalSection>

      <LegalSection id="sec-15" heading="15. Your rights and grievance redressal" icon={UserCheck}>
        <p>
          Subject to applicable law and institutional requirements, you may request access to, a
          copy (export) of, correction of, or deletion of your personal information. Because portal
          data is shared across your institution's workspace, exports and deletions are handled by
          request rather than as a self-serve download: email{' '}
          <a
            href={`mailto:${GRIEVANCE_EMAIL}`}
            className="underline hover:text-text font-medium text-primary"
          >
            {GRIEVANCE_EMAIL}
          </a>{' '}
          with enough information to verify your account, and we will act on your request within
          the timelines below.
        </p>
        <p>
          <strong>Grievance Officer:</strong> Poojan Hareshkumar Patel. For privacy questions, data
          requests, or grievances under the Digital Personal Data Protection Act, 2023 and the
          Information Technology Rules, 2021, contact{' '}
          <a
            href={`mailto:${GRIEVANCE_EMAIL}`}
            className="underline hover:text-text font-medium text-primary"
          >
            {GRIEVANCE_EMAIL}
          </a>
          . We aim to acknowledge requests within 2 business days and resolve grievances within 30
          days.
        </p>
        <p>
          General questions about this Privacy Policy may also be sent to{' '}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="underline hover:text-text font-medium text-primary"
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </LegalSection>
    </LegalPageLayout>
  );
}
