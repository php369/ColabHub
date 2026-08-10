/** Shared horizontal rail — every public page (landing, legal, and their
 * nav/footer) aligns to this same width so brand/nav/content all line up
 * across routes. */
export const RAIL = 'mx-auto w-full max-w-[1400px] px-5 sm:px-8 lg:px-12';

/** Landing-page section anchors, shared by PublicNav and Footer so a click
 * from any public page (not just the landing page itself) resolves to the
 * same ids. */
export const PUBLIC_NAV_LINKS = [
  { id: 'features', label: 'Features' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'faq', label: 'FAQs' },
] as const;
