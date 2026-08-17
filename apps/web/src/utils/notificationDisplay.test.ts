import { describe, expect, it } from 'vitest';
import {
  formatNotificationArrivedAt,
  formatNotificationBody,
  humanizeIsoInText,
} from './notificationDisplay';

describe('notificationDisplay', () => {
  it('humanizes ISO timestamps embedded in notification body text', () => {
    const raw = 'Your faculty scheduled a meeting for 2026-07-23T05:29:00.000Z.';
    const result = humanizeIsoInText(raw);
    expect(result).not.toContain('2026-07-23T05:29:00.000Z');
    expect(result).toMatch(/Jul 23, 2026 ·/);
  });

  it('formats notification body via humanize helper', () => {
    expect(formatNotificationBody('Opens 2026-08-17T10:00:00.000Z')).not.toContain('T10:00:00');
  });

  it('formats arrival time with day, clock, and relative suffix', () => {
    const recent = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const formatted = formatNotificationArrivedAt(recent);
    expect(formatted).toMatch(/Today at \d/);
    expect(formatted).toMatch(/ago$/);
  });
});
