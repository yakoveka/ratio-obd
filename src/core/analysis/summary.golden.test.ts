/**
 * Golden replay: each fixture drive's `report.txt` is what `analysis.py` printed for it, so the TypeScript summary must
 * format into exactly that text.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { loadReadingsGz } from '../../../test/fixtures';
import { formatReport } from '../../../test/reportFormat';
import { GP5 } from '../vehicles/gp5';
import { summarize, type SummaryRow, type TripSummary } from './summary';

const RUNS: readonly string[] = [
  'drive-warm-city',
  'drive-cold-start',
  'drive-warm-highway',
  'drive-voltage-step',
];

/** The Python `report` captured for `run`. */
const expectedReport = (run: string): string =>
  readFileSync(join(__dirname, '../../../test/fixtures/drives', `${run}.report.txt`), 'utf8').trimEnd();

/** The summary of one whole drive, from its gzipped readings. */
const summaryOfRun = (run: string): TripSummary => {
  const rows: SummaryRow[] = loadReadingsGz(`drives/${run}.readings.csv.gz`).map(
    (r): SummaryRow => ({ t: r.t, ecu: r.ecu, name: r.name, value: r.value }),
  );
  const summary = summarize(rows, GP5);
  if (summary === null) throw new Error(`no readings in ${run}`);
  return summary;
};

describe('summary of a whole drive', () => {
  it.each(RUNS)('reproduces the Python report for %s', (run: string) => {
    expect(formatReport(summaryOfRun(run))).toBe(expectedReport(run));
  });
});
