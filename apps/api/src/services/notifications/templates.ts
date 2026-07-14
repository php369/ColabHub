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

// ---------------------------------------------------------------------------
// P3 — application phase templates
// ---------------------------------------------------------------------------

/** Compact factory for subject + single-paragraph body templates. */
function registerSimple(key: string, subject: (d: TemplateData) => string, body: (d: TemplateData) => string): void {
  registerTemplate(key, (data) => {
    const s = subject(data);
    const b = body(data);
    return {
      subject: s,
      text: b,
      html: `<div style="font-family:sans-serif;max-width:600px;margin:0 auto"><p>${escapeHtml(b)}</p></div>`,
    };
  });
}

registerSimple('application.accepted',
  d => `Application accepted: ${d.projectTitle}`,
  d => `Congratulations! Your application for "${d.projectTitle}" was accepted by ${d.facultyName}. Your project ID is ${d.projectCode}.`);

registerSimple('application.rejected',
  d => `Application update: ${d.projectTitle}`,
  d => `Your application for "${d.projectTitle}" was not accepted${d.reason ? ` — ${d.reason}` : '.'} You can apply to other projects within your application quota.`);

registerSimple('application.released',
  d => `Project no longer available: ${d.projectTitle}`,
  d => `The project "${d.projectTitle}" has been assigned to another applicant, so your application was released. Your application slot has been freed — you can apply to another project.`);

registerSimple('application.revoked',
  d => `Application withdrawn: ${d.projectTitle}`,
  d => `The application for "${d.projectTitle}" was withdrawn by ${d.actorName}.`);

registerSimple('join-request.received',
  d => `Action needed: ${d.kindLabel}`,
  d => `${d.initiatorName} sent you a ${d.kindLabel}${d.groupName ? ` for group "${d.groupName}"` : ''}. Review it on your application page.`);

registerSimple('join-request.accepted',
  d => `Request accepted: ${d.kindLabel}`,
  d => `Your ${d.kindLabel} was accepted. ${d.detail ?? ''}`);

registerSimple('join-request.declined',
  d => `Request declined: ${d.kindLabel}`,
  d => `Your ${d.kindLabel} was declined${d.deciderName ? ` by ${d.deciderName}` : ''}.`);

registerSimple('group.member-joined',
  d => `New member in your group`,
  d => `${d.memberName} joined ${d.groupName ? `group "${d.groupName}"` : 'your group'}.`);

registerSimple('group.dissolved',
  d => `Your group was disbanded`,
  d => `${d.groupName ? `Group "${d.groupName}"` : 'Your group'} was disbanded by ${d.actorName}. You can restart your application from the application page.`);

registerSimple('extension.decided',
  d => `Group size extension ${d.approved ? 'approved' : 'rejected'}`,
  d => `Your group-size extension request for project "${d.projectTitle}" was ${d.approved ? `approved — the new member cap is ${d.newMaxSize}` : 'rejected'}${d.note ? `. Note: ${d.note}` : '.'}`);

registerSimple('meeting-request.received',
  d => `Meeting request from ${d.requesterName}`,
  d => `${d.requesterName}${d.groupName ? ` (group "${d.groupName}")` : ''} requested a meeting${d.purpose ? `: ${d.purpose}` : ''}. Confirm a slot from your dashboard.`);

registerSimple('meeting-request.confirmed',
  d => `Meeting confirmed`,
  d => `${d.facultyName} confirmed your meeting for ${d.slot}.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting-request.declined',
  d => `Meeting request declined`,
  d => `${d.facultyName} declined your meeting request.${d.note ? ` Note: ${d.note}` : ''}`);
