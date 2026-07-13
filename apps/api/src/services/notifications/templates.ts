/**
 * Notification template registry (D17).
 * Every feature registers its templates here; sendNotification() renders by key.
 * Templates receive a flat data object and must escape user-provided values.
 */

export interface RenderedTemplate {
  subject: string;
  html: string;
  text: string;
}

export type TemplateData = Record<string, string | number | boolean | undefined>;
export type TemplateRenderer = (data: TemplateData) => RenderedTemplate;

const templates = new Map<string, TemplateRenderer>();

export function registerTemplate(key: string, renderer: TemplateRenderer): void {
  if (templates.has(key)) {
    throw new Error(`Notification template already registered: ${key}`);
  }
  templates.set(key, renderer);
}

export function hasTemplate(key: string): boolean {
  return templates.has(key);
}

export function renderTemplate(key: string, data: TemplateData): RenderedTemplate {
  const renderer = templates.get(key);
  if (!renderer) {
    throw new Error(`Unknown notification template: ${key}`);
  }
  return renderer(data);
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ---------------------------------------------------------------------------
// Built-in templates
// ---------------------------------------------------------------------------

// Generic passthrough template — for one-off messages until a feature ships
// its dedicated template. data: { subject, message, instituteName? }
registerTemplate('generic', (data) => {
  const subject = String(data.subject ?? 'Notification');
  const message = String(data.message ?? '');
  const institute = data.instituteName ? String(data.instituteName) : '';
  return {
    subject,
    text: message,
    html: `<div style="font-family:sans-serif;max-width:600px;margin:0 auto">`
      + (institute ? `<p style="color:#666;font-size:12px">${escapeHtml(institute)}</p>` : '')
      + `<p>${escapeHtml(message)}</p>`
      + `</div>`,
  };
});

// Smoke-test template used by P0 verification and health checks.
registerTemplate('system.test', (data) => ({
  subject: 'Notification service test',
  text: `Notification service is wired correctly. Marker: ${data.marker ?? 'none'}`,
  html: `<p>Notification service is wired correctly. Marker: <b>${escapeHtml(data.marker ?? 'none')}</b></p>`,
}));
