import { LegalPageLayout, LegalSection, TocItem } from './LegalPageLayout';
import { SUPPORT_EMAIL } from '../../utils/contact';
import { Mail, Building2, LifeBuoy } from 'lucide-react';

const LAST_UPDATED = 'August 19, 2026';

const TOC: TocItem[] = [
  { id: 'contact-1', heading: 'Get in touch' },
  { id: 'contact-2', heading: 'Institutional inquiries' },
  { id: 'contact-3', heading: 'Technical support' },
];

const emailLink = (
  <a
    href={`mailto:${SUPPORT_EMAIL}`}
    className="font-medium text-primary underline hover:text-text"
  >
    {SUPPORT_EMAIL}
  </a>
);

export function ContactPage() {
  return (
    <LegalPageLayout
      title="Contact Us"
      lastUpdated={LAST_UPDATED}
      badge="Support & Contact"
      tocItems={TOC}
      lede="Questions about ColabHub, your subscription, billing, or account? Our team is here to help."
    >
      <div className="border-l-2 border-primary pb-8 pl-4 sm:pl-5">
        <p className="text-sm leading-relaxed text-textSecondary sm:text-[15px]">
          Whether you are exploring ColabHub for your institution or need help with an active
          workspace, the fastest way to reach us is by email. We read every message and aim to
          respond within two business days.
        </p>
      </div>

      <LegalSection id="contact-1" heading="Get in touch" icon={Mail}>
        <p>
          For general inquiries, business questions, subscription and billing matters, or technical
          support, email us at {emailLink}.
        </p>
        <p>
          Please include your institution name and a brief description of your question so we can
          route your message to the right person.
        </p>
      </LegalSection>

      <LegalSection id="contact-2" heading="Institutional inquiries" icon={Building2}>
        <p>
          Universities and educational institutions evaluating ColabHub can contact us about
          subscriptions, onboarding, implementation, and institutional requirements.
        </p>
        <p>
          Write to {emailLink} with your institution name, approximate cohort size, and any
          questions about pricing or rollout — we will follow up with next steps.
        </p>
      </LegalSection>

      <LegalSection id="contact-3" heading="Technical support" icon={LifeBuoy}>
        <p>
          For account access issues, product questions, or anything else related to your ColabHub
          workspace, email our support team at {emailLink}.
        </p>
        <p>
          If you are reporting a technical issue, include the page or feature involved, what you
          expected to happen, and any error message you saw. Screenshots help when they are
          available.
        </p>
      </LegalSection>

      <div className="border-t border-border py-8">
        <p className="text-sm font-semibold text-text">ColabHub</p>
        <p className="mt-1 text-sm leading-relaxed text-textSecondary">
          Project collaboration and management platform for universities and institutions.
        </p>
      </div>
    </LegalPageLayout>
  );
}
