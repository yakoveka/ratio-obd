/**
 * Golden replay: re-running the logger's poll loop over the fixture raw logs must reproduce their readings.csv rows.
 */

import { loadRawLog, loadReadings, type RawLog } from '../../../test/fixtures';
import { ElmError, parseReply } from '../elm/parser';
import { decodeMode01, type Reading } from './pids';

const RUN = 'sample-drive';

/** One replayed row and the window its timestamp must fall in. */
type Row = Reading & { lo: number; hi: number };

const parseForHeader = (reply: string, header: string): Uint8Array | null => {
  try {
    return parseReply(reply, 1).get(header) ?? null;
  } catch (e: unknown) {
    if (e instanceof ElmError) return null;
    throw e;
  }
};

/** The PIDs of a polling request (`010C0D1` → `[0x0c, 0x0d]`), or `null` when the command is not one. */
const requestedPids = (command: string): number[] | null => {
  const m = /^01([0-9A-F]+)$/.exec(command);
  let pids = m?.[1];
  if (pids === undefined) return null;
  // The trailing `1` is the response-count suffix, so an odd group carries it.
  if (pids.length % 2 === 1) {
    if (!pids.endsWith('1')) return null;
    pids = pids.slice(0, -1);
  }
  if (pids.length === 0) return null;
  const out: number[] = [];
  for (let i = 0; i < pids.length; i += 2) out.push(parseInt(pids.slice(i, i + 2), 16));
  return out;
};

/** Mirrors `poll` in the logger's `session.py` over a recorded slice. */
const replay = (log: RawLog, startEcu: string | null): Row[] => {
  const out: Row[] = [];
  const probeT = log.notes.find((n) => n.text.startsWith('probe '))?.t ?? null;
  let polling = startEcu !== null;
  let header: string | null = startEcu;
  for (const [i, exchange] of log.exchanges.entries()) {
    if (!polling && probeT !== null && exchange.t >= probeT) polling = true;
    if (exchange.command === 'ATSHDA0EF1') {
      header = '0E';
      continue;
    }
    if (exchange.command === 'ATSHDA05F1') {
      header = '05';
      continue;
    }
    if (exchange.command.startsWith('ATSH')) {
      header = null;
      continue;
    }
    if (!polling || header === null || exchange.reply === null || exchange.replyT === null) continue;
    const requested = requestedPids(exchange.command);
    if (requested === null) continue;
    const payload = parseForHeader(exchange.reply, header);
    if (payload === null) continue;
    const hi = log.exchanges[i + 1]?.t ?? Infinity;
    for (const row of decodeMode01(header, payload, requested)) out.push({ ...row, lo: exchange.replyT, hi });
  }
  return out;
};

describe.each<[string, string | null]>([
  ['head', null],
  ['cruise', '0E'],
])('golden replay of %s.raw.log', (name: string, startEcu: string | null) => {
  const rows = replay(loadRawLog(`${RUN}/${name}.raw.log`), startEcu);
  const csv = loadReadings(`${RUN}/${name}.readings.csv`);

  it('reproduces every row of the readings.csv', () => {
    expect(csv.length).toBe(name === 'head' ? 52 : 100);
    expect(rows.length).toBe(csv.length);
    for (const [i, want] of csv.entries()) {
      const got = rows[i];
      if (got === undefined) throw new Error(`missing row ${i}`);
      expect({
        i,
        ecu: got.ecu,
        pid: got.pid.toString(16).toUpperCase().padStart(2, '0'),
        name: got.name,
        unit: got.unit,
      }).toEqual({ i, ecu: want.ecu, pid: want.pid, name: want.name, unit: want.unit });
      expect({ i, valueMatches: Math.abs(got.value - want.value) <= 0.0005 + 1e-9 }).toEqual({
        i,
        valueMatches: true,
      });
      expect({ i, tInWindow: want.t >= got.lo - 0.0005 && want.t <= got.hi + 0.0005 }).toEqual({
        i,
        tInWindow: true,
      });
    }
  });
});
