/**
 * One scan over the logged head slice plus synthetic snapshot and Mode 09 replies, and one over a generic 11-bit car.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { loadRawLog } from '../../../test/fixtures';
import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';
import { runScan, type ScanResult } from './scan';
import type { Link } from './session';

const RUN = 'sample-drive';

const log = loadRawLog(`${RUN}/head.raw.log`);
const firstDiag = log.exchanges.findIndex((e) => e.command === '0101');
const lastDiag = log.exchanges.findIndex((e) => e.command === '06A5');
if (firstDiag < 0 || lastDiag < firstDiag) throw new Error('the fixture has no 0101 … 06A5 diag slice');
const slice = [...log.exchanges.slice(0, 11), ...log.exchanges.slice(firstDiag, lastDiag + 1)];

const replies = new Map<string, string>();
for (const exchange of slice) {
  if (exchange.reply === null) throw new Error(`no reply to ${exchange.command}`);
  replies.set(exchange.command, exchange.reply);
}

/** The scan's own exchanges: Mode 09 is not in the fixture, the snapshot replies carry one real ECU line each. */
const SNAPSHOT = new Map<string, string>([
  ['0900', 'NO DATA\r\r'],
  ['0131', '18DAF10E044131045E\r18DAF1050441310A14\r\r'],
  ['0105', '18DAF10E03410561\r18DAF1050341055F\r\r'],
  ['0106', '18DAF10E03410680\r\r'],
  ['0107', '18DAF10E03410781\r\r'],
  ['0142', '18DAF10E04414238A4\r18DAF10504414238A0\r\r'],
  ['015B', '18DAF10E03415B7B\r18DAF10503415B7B\r\r'],
]);
for (const [cmd, reply] of SNAPSHOT) replies.set(cmd, reply);

class ReplayLink implements Link {
  /** Every command the module sent, in order. */
  readonly sent: string[] = [];

  constructor(private readonly table: ReadonlyMap<string, string>) {}

  send = async (cmd: string): Promise<string> => {
    this.sent.push(cmd);
    const reply = this.table.get(cmd);
    if (reply === undefined) throw new Error(`command not in the table: ${cmd}`);
    return reply;
  };
}

describe('golden replay of the GP5 scan', () => {
  const link = new ReplayLink(replies);
  let result: ScanResult;

  beforeAll(async () => {
    result = await runScan(link, GP5, (): Date => new Date('2025-01-15T10:00:00.000Z'));
  });

  it('sends init, discovery, the diagnostics, Mode 09 and one snapshot request per PID', () => {
    expect(slice.slice(0, 11).map((e) => e.command)).toEqual([
      'ATZ',
      'ATE0',
      'ATL0',
      'ATS0',
      'ATH1',
      'ATSP7',
      'ATAT1',
      'ATSHDB33F1',
      '0100',
      '0120',
      '0140',
    ]);
    expect(link.sent).toEqual([
      ...slice.map((e) => e.command),
      '0900',
      '0131',
      '0105',
      '0106',
      '0107',
      '0142',
      '015B',
    ]);
  });

  it('reads the same diagnostics as obd-logger diag', () => {
    const raw = readFileSync(join(__dirname, '../../../test/fixtures/sample-drive/diagnostics.json'), 'utf8');
    expect(JSON.stringify(result.diagnostics, null, 2)).toBe(JSON.stringify(JSON.parse(raw), null, 2));
  });

  it('lists the ECUs that answered and their supported counts', () => {
    expect(result.ecus).toEqual(['0E', '05']);
    expect(result.supportedCount).toEqual({ '0E': 38, '05': 14 });
  });

  it('records the scan time and no Mode 09 info', () => {
    expect(result.readAt).toBe('2025-01-15T10:00:00.000Z');
    expect(result.info).toEqual({});
  });

  it('keeps the distance since codes cleared of both ECUs, 0E first', () => {
    expect(result.values.filter((v) => v.pid === 0x31).map((v) => [v.ecu, v.value])).toEqual([
      ['0E', 1118],
      ['05', 2580],
    ]);
  });

  it('reads coolant from both ECUs and no fuel trim from the hybrid one', () => {
    expect(result.values.filter((v) => v.pid === 0x05).map((v) => [v.ecu, v.value])).toEqual([
      ['0E', 57],
      ['05', 55],
    ]);
    expect(result.values.some((v) => v.ecu === '05' && (v.pid === 0x06 || v.pid === 0x07))).toBe(false);
  });
});

describe('a generic 11-bit car', () => {
  const at = ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATSP0', 'ATAT1'];
  const link = new ReplayLink(
    new Map<string, string>([
      ...at.map((cmd: string): [string, string] => [cmd, 'OK\r\r']),
      ['0100', '7E806410088180000\r\r'],
      ['0101', '7E806410100070000\r\r'],
      ['03', '7E8024300\r\r'],
      ['07', '7E8024700\r\r'],
      ['0A', '7E8024A00\r\r'],
      ['020200', 'NO DATA\r\r'],
      ['0600', 'NO DATA\r\r'],
      ['0900', 'NO DATA\r\r'],
      ['0105', '7E803410561\r\r'],
    ]),
  );
  let result: ScanResult;

  beforeAll(async () => {
    result = await runScan(link, GENERIC);
  });

  it('never sends a physical header', () => {
    expect(link.sent.some((cmd) => cmd.startsWith('ATSH'))).toBe(false);
  });

  it('finds one ECU, no warning light and no Mode 09 info', () => {
    expect(result.ecus).toEqual(['7E8']);
    expect(result.diagnostics['7E8']?.mil).toBe(false);
    expect(result.info).toEqual({});
  });

  it('reads one coolant value', () => {
    expect(result.values).toEqual([{ ecu: '7E8', pid: 0x05, name: 'coolant_temp', value: 57, unit: '°C' }]);
  });
});

describe('a car that does not answer', () => {
  it('rejects when no ECU answers 0100', async () => {
    const link = new ReplayLink(
      new Map<string, string>([
        ...['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATSP0', 'ATAT1'].map(
          (cmd: string): [string, string] => [cmd, 'OK\r\r'],
        ),
        ['0100', 'NO DATA\r\r'],
      ]),
    );
    await expect(runScan(link, GENERIC)).rejects.toThrow('no ECU answered 0100');
  });
});
