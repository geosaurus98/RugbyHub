import { describe, expect, it } from 'vitest';
import { formatTime, localDate, shiftDate, zoneLabel, isValidTimeZone, relativeAge } from './timezone';

describe('time zones (stored UTC, shown Pacific/Auckland, 24-hour)', () => {
  it('NZDT (UTC+13) in summer', () => {
    expect(formatTime('2026-12-04T06:35:00Z')).toBe('19:35');
    expect(localDate('2026-12-04T12:00:00Z')).toBe('2026-12-05'); // already tomorrow in Auckland
  });
  it('NZST (UTC+12) in winter', () => { expect(formatTime('2026-07-04T06:35:00Z')).toBe('18:35'); });
  it('handles the daylight-saving changeovers', () => {
    // NZ DST ends Sun 5 Apr 2026 03:00 NZDT (14:00 UTC 4 Apr) and starts Sun 27 Sep 2026 02:00 NZST (14:00 UTC 26 Sep).
    expect(formatTime('2026-04-04T13:59:00Z')).toBe('02:59');
    expect(formatTime('2026-04-04T14:01:00Z')).toBe('02:01');
    expect(formatTime('2026-09-26T13:59:00Z')).toBe('01:59');
    expect(formatTime('2026-09-26T14:01:00Z')).toBe('03:01');
  });
  it('midnight renders as 00:xx, never 24:xx', () => { expect(formatTime('2026-12-03T11:05:00Z')).toBe('00:05'); });
  it('other zones and labels', () => {
    expect(formatTime('2026-12-04T06:35:00Z', 'Europe/London')).toBe('06:35');
    expect(formatTime('2026-12-04T06:35:00Z', 'Australia/Sydney')).toBe('17:35');
    expect(zoneLabel('2026-12-04T06:35:00Z', 'UTC')).toMatch(/UTC/);
  });
  it('validates zones and shifts dates', () => {
    expect(isValidTimeZone('Pacific/Auckland')).toBe(true); expect(isValidTimeZone('Mars/Base')).toBe(false);
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('relative ages for "last updated" labels', () => {
    expect(relativeAge('2026-12-04T07:29:40Z', '2026-12-04T07:30:00Z')).toBe('20s ago');
    expect(relativeAge('2026-12-04T07:00:00Z', '2026-12-04T07:30:00Z')).toBe('30 min ago');
  });
});
