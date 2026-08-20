import { formatGoogleCalendarDateTime, formatScheduleDescription } from '../../utils/timezone';

describe('timezone utils', () => {
  const originalTz = process.env.TZ;

  afterAll(() => {
    process.env.TZ = originalTz;
  });

  it('formats Google Calendar datetimes as institute-local wall clock, not UTC ISO', () => {
    process.env.TZ = 'UTC';
    const start = new Date('2026-08-20T08:30:00.000Z'); // 2:00 PM IST
    const end = new Date('2026-08-20T09:00:00.000Z'); // 2:30 PM IST

    expect(formatGoogleCalendarDateTime(start, 'Asia/Kolkata')).toBe('2026-08-20T14:00:00');
    expect(formatGoogleCalendarDateTime(end, 'Asia/Kolkata')).toBe('2026-08-20T14:30:00');

    const description = formatScheduleDescription(start, end, 'Asia/Kolkata');
    expect(description).toContain('2:00 PM');
    expect(description).toContain('2:30 PM');
    expect(description).toContain('(Asia/Kolkata)');
    expect(description).not.toContain('8:30 AM');
  });
});
