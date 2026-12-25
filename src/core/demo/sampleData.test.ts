import { healthChecks } from '../analysis/health';
import { summarize } from '../analysis/summary';
import { tripTimeline } from '../analysis/timeline';
import { tripTrends } from '../analysis/trends';
import { tripPrint } from '../analysis/tripPrint';
import { EN } from '../i18n/en';
import { scanSections } from '../report/scanReport';
import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';
import { buildDemoScan, buildDemoTrips, DEMO_TRIP_ID_PREFIX } from './sampleData';

const FIXED_NOW = (): Date => new Date('2026-12-25T18:00:00.000Z');

describe('buildDemoTrips', () => {
  it.each([GENERIC, GP5])('builds 3 valid synthetic trips for $id with summaries, prints, timelines, health, and trends', (profile) => {
    const trips = buildDemoTrips(profile, FIXED_NOW);
    expect(trips).toHaveLength(3);

    for (const trip of trips) {
      expect(trip.id.startsWith(DEMO_TRIP_ID_PREFIX)).toBe(true);
      expect(Date.parse(trip.endedAt)).toBeGreaterThan(Date.parse(trip.startedAt));
      expect(trip.rows.length).toBeGreaterThan(500);

      const summary = summarize(trip.rows, profile);
      expect(summary).not.toBeNull();
      expect(summary?.distanceKm).toBeGreaterThan(1);
      expect(summary?.gearPeaks.length).toBeGreaterThanOrEqual(2);

      const print = tripPrint(trip.rows, profile);
      expect(print.length).toBeGreaterThan(100);

      const timeline = tripTimeline(trip.rows, profile);
      expect(timeline).not.toBeNull();
      expect(timeline?.segments.some((s): boolean => s.state === 'engine')).toBe(true);
      expect(timeline?.segments.some((s): boolean => s.state === 'electric')).toBe(true);
      expect(timeline?.voltage.length).toBeGreaterThan(0);
    }

    const latest = trips[trips.length - 1]!;
    const checks = healthChecks(
      {
        rows: latest.rows,
        diagnostics: latest.diagnostics,
        priorDistanceSinceClear: { [profile.ecus[0]?.address ?? '7E8']: 12265 },
      },
      profile,
      EN,
    );
    expect(checks).toHaveLength(8);
    expect(checks.find((c): boolean => c.id === 'faults')?.status).toBe('green');
    expect(checks.find((c): boolean => c.id === 'readiness')?.status).toBe('green');
    expect(checks.find((c): boolean => c.id === 'ltft')?.status).toBe('green');
    expect(checks.find((c): boolean => c.id === 'distance')?.status).toBe('green');
    if (profile.id === 'gp5') {
      expect(checks.find((c): boolean => c.id === 'warmup')?.status).toBe('green');
      expect(checks.find((c): boolean => c.id === 'coolant')?.status).toBe('green');
      expect(checks.find((c): boolean => c.id === 'voltage')?.status).toBe('green');
      expect(checks.find((c): boolean => c.id === 'misfire')?.status).toBe('green');
    }

    const trends = tripTrends(
      trips.map((trip) => ({
        id: trip.id,
        startedAt: trip.startedAt,
        summary: summarize(trip.rows, profile),
        diagnostics: trip.diagnostics,
      })),
      profile,
    );
    expect(trends).toHaveLength(3);
    expect(trends.every((t): boolean => t.ltft !== null)).toBe(true);
    expect(trends.every((t): boolean => t.misfires !== null)).toBe(true);
  });
});

describe('buildDemoScan', () => {
  it.each([GENERIC, GP5])('builds a synthetic scan report for $id with no personal identifiers', (profile) => {
    const scan = buildDemoScan(profile, FIXED_NOW);
    expect(scan.readAt).toBe('2026-12-25T18:00:00.000Z');
    expect(scan.ecus.length).toBeGreaterThanOrEqual(1);
    expect(scan.values.length).toBeGreaterThanOrEqual(5);

    const sections = scanSections(scan, profile, EN);
    expect(sections.length).toBeGreaterThanOrEqual(5);
    const allText = JSON.stringify(sections);
    expect(allText).toContain('DEMO-SAMPLE-0001');
  });
});
