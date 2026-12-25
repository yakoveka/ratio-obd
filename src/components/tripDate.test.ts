/**
 * Trip dates in local time. Inputs are built from local parts, so the test holds in any time zone.
 */

import { shortDate, tripDate } from './tripDate';

const NOW = new Date(2026, 11, 22);

describe('tripDate', () => {
  it('leaves this year out and pads the time', () => {
    expect(tripDate(new Date(2026, 10, 14, 9, 5).toISOString(), NOW)).toBe('14 November, 09:05');
  });

  it('names another year', () => {
    expect(tripDate(new Date(2025, 0, 2, 23, 59).toISOString(), NOW)).toBe('2 January 2025, 23:59');
  });
});

describe('shortDate', () => {
  it('is the day and the short month', () => {
    expect(shortDate(new Date(2026, 10, 17, 0, 5).getTime())).toBe('17 Nov');
  });
});
