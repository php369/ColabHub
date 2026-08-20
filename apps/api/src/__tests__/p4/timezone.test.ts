import { formatScheduleDescription } from '../../utils/timezone';

describe('timezone utils', () => {
  const originalTz = process.env.TZ;

  afterAll(() => {
    process.env.TZ = originalTz;
  });

  it('formats schedule description in institute-local time, not UTC wall clock', () => {
    process.env.TZ = 'UTC';
    const start = new Date('2026-08-21T04:26:00.000Z'); // 9:56 AM IST
    const end = new Date('2026-08-21T04:56:00.000Z'); // 10:26 AM IST

    const description = formatScheduleDescription(start, end, 'Asia/Kolkata');
    expect(description).toContain('9:56 AM');
    expect(description).toContain('10:26 AM');
    expect(description).toContain('(Asia/Kolkata)');
    expect(description).not.toContain('4:26 AM');
  });
});
