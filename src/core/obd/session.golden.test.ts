/**
 * Golden replay: the ELM init and the supported-PID discovery of the fixture's head slice must reproduce the logged
 * commands and `supported.json`.
 */

import { loadRawLog, loadSupported } from '../../../test/fixtures';
import { readDiagnostics, type Diagnostics } from './diagnostics';
import type { Link, SessionStart } from './session';
import { discoverSupported, initCommands, preferredEcus, probeNote, startSession } from './session';
import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';

const RUN = 'sample-drive';

const log = loadRawLog(`${RUN}/head.raw.log`);
const firstPoll = log.exchanges.findIndex((e) => e.command === '0101');
if (firstPoll < 0) throw new Error('the fixture has no 0101');
const discovery = log.exchanges
  .slice(0, firstPoll)
  .filter((e) => /^01[0-9A-F]{2}$/.test(e.command));

const commands = discovery.map((e) => e.command);

const replies = new Map<string, string>();
for (const exchange of discovery) {
  if (exchange.reply === null) throw new Error(`no reply to ${exchange.command}`);
  replies.set(exchange.command, exchange.reply);
}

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

const hex2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0');

const asHex = (supported: ReadonlyMap<string, ReadonlySet<number>>): Record<string, string[]> =>
  Object.fromEntries(
    [...supported].map(([ecu, pids]): [string, string[]] => [
      ecu,
      [...pids].map(hex2).sort(),
    ]),
  );

describe('golden replay of the head slice', () => {
  const link = new ReplayLink();
  let discovered: Map<string, Set<number>>;

  beforeAll(async () => {
    discovered = await discoverSupported(link);
  });

  it('sends the logged init commands first', () => {
    expect(initCommands(GP5)).toEqual(log.exchanges.slice(0, 8).map((e) => e.command));
  });

  it('walks the logged discovery ranges in order', () => {
    expect(commands).toEqual(['0100', '0120', '0140']);
    expect(link.sent).toEqual(commands);
  });

  it('reproduces supported.json', () => {
    expect(asHex(discovered)).toEqual(loadSupported(`${RUN}/supported.json`));
  });

  it('prefers both ECUs, the engine first whichever the profile', () => {
    expect(preferredEcus(discovered, GENERIC)).toEqual(['0E', '05']);
    expect(preferredEcus(discovered, GP5)).toEqual(['0E', '05']);
  });
});

const probeNoteLine = log.notes[0];
if (probeNoteLine === undefined) throw new Error('the fixture has no probe note');
const startUp = log.exchanges.filter((e) => e.t < probeNoteLine.t);

class OrderedLink implements Link {
  /** How many logged commands were sent, i.e. the cursor into `startUp`. */
  sent = 0;

  send = async (cmd: string): Promise<string> => {
    const exchange = startUp[this.sent];
    if (exchange === undefined) throw new Error(`unexpected command: ${cmd}`);
    if (exchange.command !== cmd) throw new Error(`expected ${exchange.command}, got ${cmd}`);
    this.sent += 1;
    if (exchange.reply === null) throw new Error(`no reply to ${exchange.command}`);
    return exchange.reply;
  };
}

describe('golden start-up of the head slice', () => {
  const link = new OrderedLink();
  let result: SessionStart;
  let diag: Diagnostics;

  beforeAll(async () => {
    result = await startSession(link, GP5, null, async (l: Link, supported: Map<string, Set<number>>): Promise<void> => {
      diag = await readDiagnostics(l, supported);
    });
  });

  it('sends every logged command up to the probe note', () => {
    expect(link.sent).toBe(startUp.length);
    expect(startUp.at(-1)?.command).toBe('010C1');
    expect(Object.keys(diag)).toEqual(['0E', '05']);
  });

  it('probes the engine ECU and reports what the note says', () => {
    expect(result.ecu).toBe('0E');
    expect(result.multiOk).toBe(true);
    expect(result.countOk).toBe(true);
    expect(probeNote(result)).toBe(probeNoteLine.text);
  });

  it('reproduces supported.json', () => {
    expect(asHex(result.supported)).toEqual(loadSupported(`${RUN}/supported.json`));
  });
});
