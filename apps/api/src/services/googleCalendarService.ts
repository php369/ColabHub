import crypto from 'crypto';
import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { GoogleCalendarToken } from '../models/GoogleCalendarToken';
import { encryptSecret, decryptSecret } from '../utils/crypto';
import { logger } from '../utils/logger';
import { ensureDate } from '../utils/timezone';

/**
 * Per-user Google Calendar integration (P4, item 26, D12). Separate OAuth
 * consent from the login flow (googleAuth.ts): requests the 'calendar.events'
 * scope with prompt=consent so a refresh token is always issued, and stores it
 * encrypted per user. All calendar operations are best-effort — a user who
 * hasn't connected, or a Calendar API failure, must never block scheduling a
 * meeting (graceful degradation, same posture as the Resend email adapter).
 */

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

function calendarRedirectUri(): string {
  return config.GOOGLE_CALENDAR_REDIRECT_URI ?? `${config.FRONTEND_URL}/dashboard/meetings/settings/calendar/callback`;
}

function signState(userId: string): string {
  const payload = `${userId}.${Date.now()}`;
  const sig = crypto.createHmac('sha256', config.JWT_SECRET).update(payload).digest('hex');
  return Buffer.from(`${payload}.${sig}`).toString('base64url');
}

/** Verifies the state token and returns the userId. Throws on tamper/expiry (30 min). */
function verifyState(state: string): string {
  const decoded = Buffer.from(state, 'base64url').toString('utf8');
  const [userId, timestamp, sig] = decoded.split('.');
  if (!userId || !timestamp || !sig) throw new Error('Malformed state');
  const expectedSig = crypto.createHmac('sha256', config.JWT_SECRET).update(`${userId}.${timestamp}`).digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    throw new Error('Invalid state signature');
  }
  if (Date.now() - Number(timestamp) > 30 * 60 * 1000) {
    throw new Error('State expired');
  }
  return userId;
}

function newOAuthClient(): OAuth2Client {
  return new OAuth2Client(config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET, calendarRedirectUri());
}

export function getCalendarAuthUrl(userId: string): string {
  const client = newOAuthClient();
  return client.generateAuthUrl({
    access_type: 'offline',
    scope: [CALENDAR_SCOPE],
    prompt: 'consent', // guarantee a refresh_token on every connect, unlike the login flow
    state: signState(userId),
  });
}

/**
 * Exchanges the OAuth code for tokens. Mirrors this repo's existing login-flow
 * shape (googleAuth.ts / AuthCallbackPage.tsx): Google redirects the BROWSER to
 * a frontend page (not this API), which then calls this exchange as an
 * authenticated request. `state` is still verified as a CSRF/integrity check —
 * its embedded userId must match the authenticated caller.
 */
export async function handleCalendarCallback(code: string, state: string, authenticatedUserId: string): Promise<{ userId: string }> {
  const stateUserId = verifyState(state);
  if (stateUserId !== authenticatedUserId) {
    throw new Error('State does not match the authenticated user');
  }
  const userId = authenticatedUserId;
  const client = newOAuthClient();
  const { tokens } = await client.getToken({ code, redirect_uri: calendarRedirectUri() });

  if (!tokens.access_token || !tokens.refresh_token) {
    throw new Error(
      'Google did not return a refresh token. Disconnect the app at ' +
      'https://myaccount.google.com/permissions and try connecting again.'
    );
  }

  await GoogleCalendarToken.findOneAndUpdate(
    { userId },
    {
      userId,
      accessTokenEnc: encryptSecret(tokens.access_token),
      refreshTokenEnc: encryptSecret(tokens.refresh_token),
      scope: tokens.scope ?? CALENDAR_SCOPE,
      expiryDate: tokens.expiry_date ?? undefined,
      connectedAt: new Date(),
    },
    { upsert: true, new: true }
  );

  logger.info(`Google Calendar connected for user ${userId}`);
  return { userId };
}

export async function disconnectCalendar(userId: string | mongoose.Types.ObjectId): Promise<void> {
  await GoogleCalendarToken.deleteOne({ userId });
}

export async function getCalendarStatus(userId: string | mongoose.Types.ObjectId): Promise<{ connected: boolean; connectedAt?: Date }> {
  const token = await GoogleCalendarToken.findOne({ userId }).select('connectedAt');
  return token ? { connected: true, connectedAt: token.connectedAt } : { connected: false };
}

async function clientForUser(userId: string | mongoose.Types.ObjectId): Promise<OAuth2Client | null> {
  const token = await GoogleCalendarToken.findOne({ userId });
  if (!token) return null;

  const client = newOAuthClient();
  client.setCredentials({
    access_token: decryptSecret(token.accessTokenEnc),
    refresh_token: decryptSecret(token.refreshTokenEnc),
    expiry_date: token.expiryDate,
  });

  // Persist a refreshed access token so we don't re-hit the refresh endpoint every call.
  client.on('tokens', (newTokens) => {
    if (newTokens.access_token) {
      GoogleCalendarToken.updateOne(
        { userId },
        {
          accessTokenEnc: encryptSecret(newTokens.access_token),
          ...(newTokens.expiry_date ? { expiryDate: newTokens.expiry_date } : {}),
        }
      ).catch((err) => logger.error('Failed to persist refreshed calendar token:', err));
    }
  });

  return client;
}

export interface CalendarEventInput {
  summary: string;
  description?: string;
  start: Date;
  end: Date;
  location?: string;
  /** Explicit IANA zone (e.g. 'Asia/Kolkata') — always set, so Google never has to guess. */
  timeZone: string;
  /** Other participants' emails — invited via Google's own attendee/invite flow, no OAuth of their own required. */
  attendeeEmails?: string[];
}

/** Best-effort: returns the created event ID, or null if the user isn't connected or the call fails. */
export async function createCalendarEvent(
  userId: string | mongoose.Types.ObjectId,
  event: CalendarEventInput
): Promise<string | null> {
  try {
    const client = await clientForUser(userId);
    if (!client) return null;
    const calendar = google.calendar({ version: 'v3', auth: client });
    const { data } = await calendar.events.insert({
      calendarId: 'primary',
      sendUpdates: 'all',
      requestBody: {
        summary: event.summary,
        description: event.description,
        location: event.location,
        // Absolute UTC instant (RFC3339 with Z). Google places the event correctly;
        // timeZone is the institute zone for display/recurrence context. Do NOT send
        // a zoneless wall-clock string here — that shifted the event block by the
        // IST offset while the description stayed correct.
        start: { dateTime: ensureDate(event.start).toISOString(), timeZone: event.timeZone },
        end: { dateTime: ensureDate(event.end).toISOString(), timeZone: event.timeZone },
        attendees: event.attendeeEmails?.map((email) => ({ email })),
      },
    });
    return data.id ?? null;
  } catch (error) {
    logger.error(`Calendar event create failed for user ${userId}:`, error);
    return null;
  }
}

export async function updateCalendarEvent(
  userId: string | mongoose.Types.ObjectId,
  eventId: string,
  event: CalendarEventInput
): Promise<boolean> {
  try {
    const client = await clientForUser(userId);
    if (!client) return false;
    const calendar = google.calendar({ version: 'v3', auth: client });
    await calendar.events.patch({
      calendarId: 'primary',
      eventId,
      sendUpdates: 'all',
      requestBody: {
        summary: event.summary,
        description: event.description,
        location: event.location,
        start: { dateTime: ensureDate(event.start).toISOString(), timeZone: event.timeZone },
        end: { dateTime: ensureDate(event.end).toISOString(), timeZone: event.timeZone },
        attendees: event.attendeeEmails?.map((email) => ({ email })),
      },
    });
    return true;
  } catch (error) {
    logger.error(`Calendar event update failed for user ${userId}, event ${eventId}:`, error);
    return false;
  }
}

export interface CalendarEventRef {
  userId: mongoose.Types.ObjectId;
  eventId: string;
}

/**
 * Creates ONE calendar event on the organizer's (scheduler's) calendar, with
 * every other participant added as a Google attendee by email — the standard
 * organizer-invites-attendees model, matching how Google Meet/Calendar itself
 * schedules group meetings. Google emails/syncs attendees automatically; they
 * never need their own OAuth connection to this app. Returns a single-entry
 * ref array (or empty if the organizer hasn't connected Calendar or the call
 * fails) so callers that stored/loop over `CalendarEventRef[]` don't change.
 */
export async function createEventForOrganizer(
  organizerId: string | mongoose.Types.ObjectId,
  attendeeEmails: string[],
  event: CalendarEventInput
): Promise<CalendarEventRef[]> {
  const eventId = await createCalendarEvent(organizerId, { ...event, attendeeEmails });
  return eventId ? [{ userId: new mongoose.Types.ObjectId(organizerId.toString()), eventId }] : [];
}

/** Updates the organizer's event (e.g. on reschedule/edit) — re-sends invites to attendees via sendUpdates: 'all'. */
export async function updateEventForParticipants(
  existing: CalendarEventRef[],
  event: CalendarEventInput
): Promise<void> {
  await Promise.all(existing.map((ref) => updateCalendarEvent(ref.userId, ref.eventId, event)));
}

/** Deletes the organizer's event (e.g. on cancel) — notifies attendees via sendUpdates: 'all'. */
export async function deleteEventForParticipants(existing: CalendarEventRef[]): Promise<void> {
  await Promise.all(existing.map((ref) => deleteCalendarEvent(ref.userId, ref.eventId)));
}

export async function deleteCalendarEvent(
  userId: string | mongoose.Types.ObjectId,
  eventId: string
): Promise<boolean> {
  try {
    const client = await clientForUser(userId);
    if (!client) return false;
    const calendar = google.calendar({ version: 'v3', auth: client });
    await calendar.events.delete({ calendarId: 'primary', eventId, sendUpdates: 'all' });
    return true;
  } catch (error) {
    // Already-deleted events 404 — not worth surfacing as a failure.
    logger.warn(`Calendar event delete failed for user ${userId}, event ${eventId}:`, error);
    return false;
  }
}
