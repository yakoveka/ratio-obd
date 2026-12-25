/**
 * Golden replay: re-running `read_diagnostics` over the fixture's diag slice must reproduce diagnostics.json (same JSON text up to the
 * position of integer-like MID keys, which JS always enumerates first).
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { loadRawLog, loadSupported } from '../../../test/fixtures';
import { misfireCounts, readDiagnostics, type Diagnostics } from './diagnostics';
import type { Link } from './session';

const RUN = 'sample-drive';

const log = loadRawLog(`${RUN}/head.raw.log`);
const from = log.exchanges.findIndex((e) => e.command === '0101');
const to = log.exchanges.findIndex((e) => e.command === '06A5');
if (from < 0 || to < from) throw new Error('the fixture has no 0101 … 06A5 diag slice');
const slice = log.exchanges.slice(from, to + 1);

const commands = slice.map((e) => e.command);

const replies = new Map<string, string>();
for (const exchange of slice) {
  if (exchange.reply === null) throw new Error(`no reply to ${exchange.command}`);
  replies.set(exchange.command, exchange.reply);
}

const supported = new Map<string, Set<number>>(
  Object.entries(loadSupported(`${RUN}/supported.json`)).map(
    ([ecu, pids]): [string, Set<number>] => [ecu, new Set(pids.map((p: string): number => parseInt(p, 16)))],
  ),
);

class ReplayLink implements Link {
  /** Every command the module sent, in order. */
  readonly sent: string[] = [];

  send = async (cmd: string): Promise<string> => {
    this.sent.push(cmd);
    const reply = replies.get(cmd);
    if (reply === undefined) throw new Error(`command not in the fixture slice: ${cmd}`);
    return reply;
  };
}

describe('golden replay of the diagnostics slice', () => {
  const link = new ReplayLink();
  let diag: Diagnostics;

  beforeAll(async () => {
    diag = await readDiagnostics(link, supported);
  });

  it('covers the 20 diag exchanges with no repeated command', () => {
    expect(slice).toHaveLength(20);
    expect(new Set(commands).size).toBe(commands.length);
  });

  it('sends the logged commands in the logged order', () => {
    expect(commands).toEqual([
      '0101',
      '03',
      '07',
      '0A',
      '020200',
      '0600',
      '0620',
      '0640',
      '0660',
      '0680',
      '06A0',
      '0601',
      '0602',
      '0621',
      '0631',
      '0635',
      '06A2',
      '06A3',
      '06A4',
      '06A5',
    ]);
    expect(link.sent).toEqual(commands);
  });

  it('reproduces diagnostics.json', () => {
    const raw = readFileSync(join(__dirname, '../../../test/fixtures/sample-drive/diagnostics.json'), 'utf8');
    // JS enumerates canonical integer keys ('21', '31', '35') first; Python keeps insertion order, so the fixture
    // is compared through JS's own serialization.
    expect(JSON.stringify(diag, null, 2)).toBe(JSON.stringify(JSON.parse(raw), null, 2));
  });

  it('decodes the misfire counters of cylinders 1–4', () => {
    expect(misfireCounts(diag['0E']?.mode06 ?? {})).toEqual([
      { cylinder: 1, average: 0, lastCycle: 2 },
      { cylinder: 2, average: 3, lastCycle: 3 },
      { cylinder: 3, average: 3, lastCycle: 4 },
      { cylinder: 4, average: 0, lastCycle: 0 },
    ]);
  });
});
