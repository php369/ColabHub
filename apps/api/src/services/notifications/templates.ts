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

/** Every registered template key — drives the D19 channel-matrix admin UI (P8). */
export function listTemplateKeys(): string[] {
  return [...templates.keys()].sort();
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

/**
 * Meeting/reschedule templates receive raw ISO timestamps (callers pass
 * `.toISOString()` so the value round-trips cleanly through TemplateData's
 * string type) — this renders them human-readable wherever they're
 * interpolated into notification text, instead of leaking the ISO literal
 * (e.g. "2026-07-23T05:29:00.000Z") into what the user reads.
 */
function formatDateTime(value: TemplateData[string]): string {
  if (typeof value !== 'string') return String(value ?? '');
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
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

registerSimple('application.submitted',
  d => `Application submitted: ${d.projectTitles}`,
  d => `${d.submitterName} submitted your group's application to ${d.projectTitles}.`);

registerSimple('application.received',
  d => `New application: ${d.projectTitle}`,
  d => `${d.applicantLabel} applied to "${d.projectTitle}". Review it from your applications page.`);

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
  d => `${d.facultyName} confirmed your meeting for ${formatDateTime(d.slot)}.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting-request.declined',
  d => `Meeting request declined`,
  d => `${d.facultyName} declined your meeting request.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting-request.counter-proposed',
  () => `Faculty proposed a new time`,
  d => `Your faculty proposed a different time: ${formatDateTime(d.slot)}. Review and accept or decline from your dashboard.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting-request.counter-accepted',
  () => `Proposed time accepted`,
  d => `The student accepted your proposed meeting time${d.slot ? `: ${formatDateTime(d.slot)}` : ''}.`);

registerSimple('meeting-request.counter-declined',
  () => `Proposed time declined`,
  d => `${d.requesterName} declined your proposed meeting time. The original request is now closed.`);

// ---------------------------------------------------------------------------
// P4 — meeting lifecycle templates
// ---------------------------------------------------------------------------

registerSimple('meeting.scheduled',
  () => `Meeting scheduled`,
  d => `${d.facultyName} scheduled a meeting for ${formatDateTime(d.meetingDate)}.`);

registerSimple('meeting.edited',
  () => `Meeting updated`,
  d => `Your meeting was rescheduled to ${formatDateTime(d.meetingDate)} by the faculty.`);

registerSimple('meeting.cancelled',
  () => `Meeting cancelled`,
  d => `Your meeting was cancelled.${d.reason ? ` Reason: ${d.reason}` : ''}`);

registerSimple('meeting.scheduled-internal',
  () => `Internal group meeting scheduled`,
  d => `${d.schedulerName} scheduled an internal group meeting for ${formatDateTime(d.meetingDate)}.`);

registerSimple('meeting.edited-internal',
  () => `Internal group meeting updated`,
  d => `Your internal group meeting was rescheduled to ${formatDateTime(d.meetingDate)}.`);

registerSimple('meeting.ended-internal',
  () => `Internal group meeting ended`,
  () => `A group member marked your internal meeting as ended.`);

registerSimple('meeting.reschedule-requested',
  () => `Reschedule request`,
  d => `${d.requesterName} requested to reschedule to ${formatDateTime(d.proposedSlot)}. Reason: ${d.reason}`);

registerSimple('meeting.reschedule-approved',
  () => `Reschedule approved`,
  d => `Your reschedule request was approved. New time: ${formatDateTime(d.meetingDate)}.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting.reschedule-declined',
  () => `Reschedule declined`,
  d => `Your reschedule request was declined. The meeting stays at its original time.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting.attendance-marked',
  () => `Meeting attendance recorded`,
  () => `Your faculty recorded attendance for the meeting. The group leader can now submit the MoM.`);

registerSimple('meeting.mom-submitted',
  () => `MoM submitted for review`,
  () => `A minutes-of-meeting submission is waiting for your review.`);

registerSimple('meeting.mom-approved',
  () => `MoM approved`,
  () => `Your minutes-of-meeting submission was approved and signed. The signed PDF is available on the meeting.`);

registerSimple('meeting.mom-rejected',
  () => `MoM needs changes`,
  d => `Your minutes-of-meeting submission was rejected: ${d.reason}. You can resubmit.`);

// ---------------------------------------------------------------------------
// P5 — submissions & grading templates
// ---------------------------------------------------------------------------

registerSimple('submission.report-submitted',
  d => `New submission: ${d.componentName}`,
  d => `A student report for "${d.componentName}" was submitted and is ready for grading.`);

// ---------------------------------------------------------------------------
// P6 — external evaluation panel templates
// ---------------------------------------------------------------------------

// Deliberately carries panel + date/slot only — no student list, no exact times.
registerSimple('panel.duty-assigned',
  d => `External evaluation duty: Panel ${d.panelNumber}`,
  d => `You have been assigned to external evaluation Panel ${d.panelNumber}${d.department ? ` (${d.department})` : ''}. Schedule: ${d.schedule}. Details are available on your dashboard.`);

registerSimple('panel.duty-removed',
  d => `Removed from Panel ${d.panelNumber}`,
  d => `You are no longer a member of external evaluation Panel ${d.panelNumber}.`);

registerSimple('panel.published-student',
  () => `External evaluation scheduled`,
  d => `Your external evaluation is scheduled on ${d.date} (${d.slot}) before Panel ${d.panelNumber}. Panel details are on your home page.`);

// ---------------------------------------------------------------------------
// P7 — carry-forward & project continuity templates (D6/D7)
// ---------------------------------------------------------------------------

registerSimple('carry-forward.received',
  d => `Continuation request: ${d.projectTitle}`,
  d => `${d.requesterName} wants to continue "${d.projectTitle}" as a ${d.targetTypeLabel} project in ${d.termLabel}. Review it on your applications page.`);

registerSimple('carry-forward.member-notified',
  d => `Continuation requested: ${d.projectTitle}`,
  d => `${d.requesterName} asked to continue "${d.projectTitle}" (which you worked on) into ${d.termLabel}. You'll be notified once ${d.facultyName} decides.`);

registerSimple('carry-forward.approved',
  d => `Carry-forward approved: ${d.projectTitle}`,
  d => `${d.facultyName} approved your continuation request. Your new project ID is ${d.projectCode}.`);

registerSimple('carry-forward.declined',
  d => `Carry-forward declined: ${d.projectTitle}`,
  d => `${d.facultyName} declined your continuation request${d.reason ? ` — ${d.reason}` : '.'} You've been returned to the normal application flow.`);

registerSimple('carry-forward.member-dropped',
  d => `Not carried forward: ${d.projectTitle}`,
  d => `"${d.projectTitle}" was carried forward into ${d.termLabel} without you — you weren't eligible (${d.reason}). You can still join a group through the normal application flow.`);

// ---------------------------------------------------------------------------
// P8 — notification system: digest batching (D19) and deadline reminders
// ---------------------------------------------------------------------------

/** Batches every pending digest-mode email row for one user into one message (worker/notificationJobs.ts). */
registerTemplate('digest.daily', (data) => {
  const count = Number(data.count ?? 0);
  const items = String(data.items ?? '');
  const subject = `Daily digest: ${count} update${count === 1 ? '' : 's'}`;
  return {
    subject,
    text: items,
    html: `<div style="font-family:sans-serif;max-width:600px;margin:0 auto">`
      + `<p>${count} update${count === 1 ? '' : 's'} from your portal:</p>`
      + `<pre style="white-space:pre-wrap;font-family:sans-serif">${escapeHtml(items)}</pre>`
      + `</div>`,
  };
});

registerSimple('reminder.deadline',
  d => `Deadline reminder: ${d.componentName}`,
  d => `You haven't submitted "${d.componentName}" yet. The window closes ${formatDateTime(d.deadline)}. Submit from your dashboard before it closes.`);

// ---------------------------------------------------------------------------
// M4 — billing/subscription templates. The failure-path templates are
// time-critical (2-day grace period, MD4) — SystemConfig must never route
// them through digest mode, or the warning can arrive after access is
// already suspended. Enforced by the caller (webhookService.ts /
// gracePeriodJob), not by the template itself.
// ---------------------------------------------------------------------------

// MD11: our own itemized invoice, always linked — never rely on Razorpay's own receipt.
// A dedicated (non-simple) template so the HTML body can carry a real link to invoiceUrl;
// registerSimple's escapeHtml-everything body can't express an <a href>.
registerTemplate('billing.payment-succeeded', (d) => {
  const subject = `Payment received — invoice ${d.invoiceNumber}`;
  const invoiceUrl = d.invoiceUrl ? String(d.invoiceUrl) : undefined;
  const text = `We've received your payment of ${d.amount}. Invoice ${d.invoiceNumber}${invoiceUrl ? ` (${invoiceUrl})` : ''} is on your billing page. Your next billing date is ${formatDateTime(d.nextBillingDate)}.`;
  const invoiceLine = invoiceUrl
    ? `Invoice <a href="${escapeHtml(invoiceUrl)}">${escapeHtml(d.invoiceNumber)}</a> is attached to your billing page.`
    : `Invoice ${escapeHtml(d.invoiceNumber)} is attached to your billing page.`;
  return {
    subject,
    text,
    html: `<div style="font-family:sans-serif;max-width:600px;margin:0 auto">`
      + `<p>We've received your payment of ${escapeHtml(d.amount)}. ${invoiceLine}</p>`
      + `<p>Your next billing date is ${escapeHtml(formatDateTime(d.nextBillingDate))}.</p>`
      + `</div>`,
  };
});

registerSimple('billing.payment-failed',
  () => `Action needed: payment failed`,
  d => `Your scheduled payment of ${d.amount} could not be processed. Your institute's access is not affected yet, but please update your payment method within ${d.graceDays} days to avoid a suspension.`);

registerSimple('billing.suspended',
  () => `Institute access suspended — payment overdue`,
  d => `Your institute's access has been suspended after ${d.graceDays} days of an unresolved payment failure. The billing page remains reachable so you can resolve this — every other page is blocked until payment succeeds.`);

registerSimple('billing.reactivated',
  () => `Institute access restored`,
  d => `Your payment succeeded and full access has been restored. Your next billing date is ${formatDateTime(d.nextBillingDate)}.`);

registerSimple('billing.subscription-completed',
  () => `Subscription cycle limit reached`,
  () => `Your institute's billing subscription has reached its cycle limit and will not auto-renew further. Contact support to set up continued billing.`);

registerSimple('billing.subscription-cancelled',
  () => `Your ColabHub subscription has ended`,
  () => `Your ColabHub subscription has ended and portal access for this institute has been withdrawn. If you would like to subscribe again, write to support@colabhub.in — we would be glad to help you start a new subscription.`);

registerSimple('billing.dns-unverified-ending',
  () => `Subscription will not renew — domain verification incomplete`,
  d => `Your first billing cycle was paid and is not refundable. Domain (DNS) verification is still incomplete, so this subscription will not renew. You can finish DNS setup until ${formatDateTime(d.endDate) || 'the end of the paid cycle'}. After that date, access is withdrawn. Completing verification before then unlocks the portal for the rest of this paid cycle.`);

registerSimple('billing.payment-method-removed',
  () => `Payment method removed — access continues until period end`,
  d => `The payment method on this subscription is no longer available, so the subscription will not renew. You keep access until ${formatDateTime(d.endDate) || 'the end of the cycle already paid'}. After that date, access is withdrawn. This is not a refund of the current cycle.`);

registerTemplate('billing.access-revoked-dns', (d) => {
  const name = String(d.pocName || '').trim() || 'there';
  const institute = String(d.instituteName || 'your institution');
  const subject = `Access to ColabHub has ended — ${institute}`;
  const text =
    `Dear ${name},\n\n`
    + `Thank you for starting with ColabHub for ${institute}.\n\n`
    + `Your first billing cycle was paid. Completing domain (DNS) verification was required to unlock the portal. That step was not finished by the end of the paid cycle, so the subscription has now ended and access for this institute has been withdrawn.\n\n`
    + `The amount already paid is not refundable. A successful payment shows intent to take that first cycle; DNS verification is an onboarding obligation, not a condition that reverses a completed charge. Please see our Refund Policy for the full terms.\n\n`
    + `If you decide to use ColabHub again, write to support@colabhub.in. We will help you start a new subscription. We hope to work with you in the future.\n\n`
    + `The ColabHub team`;
  return {
    subject,
    text,
    html: `<div style="font-family:sans-serif;max-width:600px;margin:0 auto;line-height:1.55;color:#222">`
      + `<p>Dear ${escapeHtml(name)},</p>`
      + `<p>Thank you for starting with ColabHub for <strong>${escapeHtml(institute)}</strong>.</p>`
      + `<p>Your first billing cycle was paid. Completing domain (DNS) verification was required to unlock the portal. That step was not finished by the end of the paid cycle, so the subscription has now ended and access for this institute has been withdrawn.</p>`
      + `<p>The amount already paid is not refundable. A successful payment shows intent to take that first cycle; DNS verification is an onboarding obligation, not a condition that reverses a completed charge. Please see our Refund Policy for the full terms.</p>`
      + `<p>If you decide to use ColabHub again, write to <a href="mailto:support@colabhub.in">support@colabhub.in</a>. We will help you start a new subscription. We hope to work with you in the future.</p>`
      + `<p>The ColabHub team</p>`
      + `</div>`,
  };
});

registerTemplate('billing.access-revoked-payment-method', (d) => {
  const name = String(d.pocName || '').trim() || 'there';
  const institute = String(d.instituteName || 'your institution');
  const subject = `Access to ColabHub has ended — ${institute}`;
  const text =
    `Dear ${name},\n\n`
    + `Your ColabHub subscription for ${institute} has ended. The payment method on file was no longer available, so the subscription could not renew. Access for this institute has now been withdrawn.\n\n`
    + `The cycle already paid is not refunded. If you would like to subscribe again, write to support@colabhub.in — we would be glad to help.\n\n`
    + `The ColabHub team`;
  return {
    subject,
    text,
    html: `<div style="font-family:sans-serif;max-width:600px;margin:0 auto;line-height:1.55;color:#222">`
      + `<p>Dear ${escapeHtml(name)},</p>`
      + `<p>Your ColabHub subscription for <strong>${escapeHtml(institute)}</strong> has ended. The payment method on file was no longer available, so the subscription could not renew. Access for this institute has now been withdrawn.</p>`
      + `<p>The cycle already paid is not refunded. If you would like to subscribe again, write to <a href="mailto:support@colabhub.in">support@colabhub.in</a> — we would be glad to help.</p>`
      + `<p>The ColabHub team</p>`
      + `</div>`,
  };
});

// ---------------------------------------------------------------------------
// M2 — self-serve/admin-mediated enrollment templates.
// ---------------------------------------------------------------------------

/** MD10: onboarding-form POC email verification. Not a "simple" template — a raw 6-digit code
 * benefits from monospaced/large rendering, which escapeHtml-wrapped plain text can't give it. */
registerTemplate('onboarding.email-otp', (d) => {
  const code = String(d.code ?? '');
  const subject = 'Your ColabHub verification code';
  return {
    subject,
    text: `Your verification code is ${code}. It expires in 10 minutes.`,
    html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto">`
      + `<p>Your verification code is:</p>`
      + `<p style="font-size:28px;font-weight:700;letter-spacing:0.1em;margin:12px 0">${escapeHtml(code)}</p>`
      + `<p style="color:#666">It expires in 10 minutes. If you didn't request this, you can ignore it.</p>`
      + `</div>`,
  };
});

/**
 * M2: fired the moment /onboarding/:token/submit succeeds, self-serve only. The wizard has no
 * per-step URL and no draft persistence — a tab closed, a browser-back gesture, or a lost
 * session between submitting and finishing payment would otherwise leave the point of contact
 * with no way back to their own submission except contacting support. This is that way back:
 * the same token URL every other stage of the flow already resolves correctly against
 * (checkout if unpaid, DNS challenge if paid, "already set up" if done) — sent once, not
 * repeated on every later stage transition.
 */
registerTemplate('enrollment.resume-link', (d) => {
  const link = String(d.link ?? '');
  const name = d.instituteName ? String(d.instituteName) : 'your institution';
  const subject = 'Your ColabHub enrollment link — save this';
  return {
    subject,
    text: `We've received your enrollment details for ${name}. Bookmark this link to pick up right where you left off, whether that's payment or verification: ${link}`,
    html: `<div style="font-family:sans-serif;max-width:600px;margin:0 auto">`
      + `<p>We've received your enrollment details for <strong>${escapeHtml(name)}</strong>.</p>`
      + `<p><a href="${escapeHtml(link)}">Continue your enrollment</a> — save this email, it's the way back if you close this tab before you're done.</p>`
      + `</div>`,
  };
});

/** MD3: fired once the frozen-pending-dns -> active transition completes (DNS ownership
 * verified) — deliberately distinct from billing.payment-succeeded (fires earlier, at payment). */
registerSimple('enrollment.welcome',
  d => `${d.instituteName ?? 'Your institute'} is live on ColabHub`,
  () => `Domain ownership verified — your institute is fully active. Sign in to start adding term plans, uploading eligibility, and inviting your team.`);

/** MD3: Institution-tier "set price and approve" — emails the same enrollmentToken URL used
 * throughout onboarding, now resolving to a payment step instead of a review-pending screen. */
registerTemplate('enrollment.payment-link', (d) => {
  const link = String(d.link ?? '');
  const amount = String(d.amount ?? '');
  const subject = `${d.instituteName ?? 'Your institute'} — payment link ready`;
  return {
    subject,
    text: `Your Institution-tier plan is priced at ${amount}/month. Complete payment to unlock your institute: ${link}`,
    html: `<div style="font-family:sans-serif;max-width:600px;margin:0 auto">`
      + `<p>Your Institution-tier plan is priced at <strong>${escapeHtml(amount)}/month</strong>.</p>`
      + `<p><a href="${escapeHtml(link)}">Complete payment to unlock your institute</a>.</p>`
      + `</div>`,
  };
});
