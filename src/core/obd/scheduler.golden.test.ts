/**
 * Golden replay: polling the fixture's head slice with the ported scheduler must reproduce the logged commands and
 * `head.readings.csv` row by row.
 */

import { loadRawLog, loadReadings, loadSupported } from '../../../test/fixtures';
import type { Link } from './session';
import type { Row } from './scheduler';
import { poll } from './scheduler';
import { GP5 } from '../vehicles/gp5';

const RUN = 'sample-drive';

const log = loadRawLog(`${RUN}/head.raw.log`);
const probeNote = log.notes[0];
if (probeNote === undefined) throw new Error('the fixture has no probe note');
/** Every exchange from the probe note on: the header command and the 39 polling requests. */
const polling = log.exchanges.filter((e) => e.t >= probeNote.t);

const supported = new Map<string, Set<number>>(
  Object.entries(loadSupported(`${RUN}/supported.json`)).map(([ecu, pids]): [string, Set<number>] => [
    ecu,
    new Set(pids.map((pid: string): number => parseInt(pid, 16))),
  ]),
);

class OrderedLink implements Link {
  /** How many logged commands were sent, i.e. the cursor into `polling`. */
  sent = 0;
  /** The exchange that was served last. */
  index = -1;
  /** When the last served reply arrived. */
  replyT = Number.NaN;

  send = async (cmd: string): Promise<string> => {
    const exchange = polling[this.sent];
    if (exchange === undefined) throw new Error(`unexpected command: ${cmd}`);
    if (exchange.command !== cmd) throw new Error(`expected ${exchange.command}, got ${cmd}`);
    this.sent += 1;
    this.index = this.sent - 1;
    if (exchange.reply === null) throw new Error(`no reply to ${exchange.command}`);
    if (exchange.replyT === null) throw new Error(`no reply time for ${exchange.command}`);
    this.replyT = exchange.replyT;
    return exchange.reply;
  };
}

/** One replayed row and the window its timestamp must fall in. */
type WindowedRow = Row & { lo: number; hi: number };

describe('golden replay of the logged polling', () => {
  const link = new OrderedLink();
  const rows: WindowedRow[] = [];
  const csv = loadReadings(`${RUN}/head.readings.csv`);

  beforeAll(async () => {
    await poll(
      link,
      supported,
      GP5,
      (row: Row): void => {
        rows.push({ ...row, lo: link.replyT, hi: polling[link.index + 1]?.t ?? Infinity });
      },
      { multiOk: true, countOk: true, cycles: 13, clock: (): number => link.replyT },
    );
  });

  it('sends the logged polling commands in order', () => {
    expect(polling).toHaveLength(40);
    expect(link.sent).toBe(polling.length);
  });

  it('reproduces every row of the readings.csv', () => {
    expect(csv).toHaveLength(52);
    expect(rows).toHaveLength(csv.length);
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
