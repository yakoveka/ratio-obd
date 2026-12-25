import { readFileSync } from 'fs';
import { join } from 'path';
import { z } from 'zod';
import { loadRawLog, type RawLog } from '../../../test/fixtures';
import { ELM_ERRORS, ElmError, parseMode01, parseReply, splitMode01 } from './parser';

const hex = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s, 'hex'));
const toHex = (b: Uint8Array): string => Buffer.from(b).toString('hex').toUpperCase();

describe('unit tests ported from the logger', () => {
  it('parses a headerless single response', () => {
    expect(parseMode01('410C1AF8\r\r', 0x0c)).toEqual([{ ecu: null, data: hex('1AF8') }]);
  });

  it('gives the source ECU per line with headers on', () => {
    const raw = '18DAF10503410D00\r18DAF10E03410D00\r';
    expect(parseMode01(raw, 0x0d)).toEqual([
      { ecu: '05', data: hex('00') },
      { ecu: '0E', data: hex('00') },
    ]);
  });

  it('ignores SEARCHING and echo lines', () => {
    const raw = '010C\rSEARCHING...\r18DAF10E04410C0000\r';
    expect(parseMode01(raw, 0x0c)).toEqual([{ ecu: '0E', data: hex('0000') }]);
  });

  it('ignores lines for other PIDs', () => {
    expect(parseMode01('18DAF10E03410D10\r', 0x0c)).toEqual([]);
  });

  it('returns nothing for NO DATA', () => {
    expect(parseMode01('NO DATA\r', 0x0c)).toEqual([]);
    expect([...parseReply('NO DATA\r', 1)]).toEqual([]);
  });

  it.each([...ELM_ERRORS])('throws ElmError on %s', (line: string) => {
    let caught: unknown = null;
    try {
      parseMode01(`${line}\r`, 0x0c);
    } catch (e: unknown) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ElmError);
    expect(caught instanceof ElmError ? caught.message : null).toBe(line);
  });

  it('parses the real iCar Pro 2S reply to 0100 (05 first, then 0E)', () => {
    const raw = '18DAF10506410098188003\r18DAF10E064100BE3FA813\r\r';
    expect(parseMode01(raw, 0x00)).toEqual([
      { ecu: '05', data: hex('98188003') },
      { ecu: '0E', data: hex('BE3FA813') },
    ]);
  });

  it('parses a single-frame reply from two ECUs', () => {
    const raw = '18DAF10506410098188003\r18DAF10E064100BE3FA813\r\r';
    expect([...parseReply(raw, 1)]).toEqual([
      ['05', hex('410098188003')],
      ['0E', hex('4100BE3FA813')],
    ]);
  });

  it('reassembles interleaved multi-frame replies from two ECUs', () => {
    const raw =
      '18DAF10E1014490201475035\r' +
      '18DAF1051014490201475035\r' +
      '18DAF10E2130303030303031\r' +
      '18DAF1052130303030303031\r' +
      '18DAF10E2200000000000000\r' +
      '18DAF1052200000000000000\r';
    const want = hex('4902014750353030303030303100000000000000');
    expect([...parseReply(raw, 9)]).toEqual([
      ['0E', want],
      ['05', want],
    ]);
  });

  it('trims padding to the declared length', () => {
    expect([...parseReply('18DAF10E03410D3CAAAAAAAA\r', 1)]).toEqual([['0E', hex('410D3C')]]);
  });

  it('drops the message on an out-of-sequence frame', () => {
    const raw = '18DAF10E1014490201475035\r18DAF10E2330303030303031\r';
    expect([...parseReply(raw, 9)]).toEqual([]);
  });

  it('ignores other modes', () => {
    expect([...parseReply('18DAF10506410098188003\r18DAF10E064100BE3FA813\r', 3)]).toEqual([]);
  });

  it('parses Mode 01 out of a multi-frame payload', () => {
    const raw = '18DAF10E100C4100BE3FA813\r18DAF10E214120801DB011\r';
    expect(parseMode01(raw, 0x00)).toEqual([{ ecu: '0E', data: hex('BE3FA8134120801DB011') }]);
  });

  it('parses a multi-frame payload whose first frame stands alone', () => {
    expect([...parseReply('18DAF10E1014490201475035\r', 9)]).toEqual([]);
  });

  it('skips a malformed headerless line instead of raising', () => {
    expect([...parseReply('410C1AF\r', 1)]).toEqual([]);
  });

  it('walks every PID/data pair', () => {
    expect(splitMode01(hex('410C1AF80D3C'), new Map([[0x0c, 2], [0x0d, 1]]))).toEqual([
      { pid: 0x0c, data: hex('1AF8') },
      { pid: 0x0d, data: hex('3C') },
    ]);
  });

  it('stops at an unknown PID', () => {
    expect(splitMode01(hex('410C1AF80D3C'), new Map([[0x0c, 2]]))).toEqual([{ pid: 0x0c, data: hex('1AF8') }]);
  });

  it('stops at truncated data', () => {
    expect(splitMode01(hex('410C1AF8'), new Map([[0x0c, 4]]))).toEqual([]);
  });
});

describe('11-bit CAN', () => {
  it('parses a single-frame reply with the whole 3-hex id as the ECU', () => {
    expect(parseMode01('7E804410C1AF8\r\r', 0x0c)).toEqual([{ ecu: '7E8', data: hex('1AF8') }]);
  });

  it('gives the source ECU per line with 3-hex headers', () => {
    expect(parseMode01('7E803410D3C\r7E903410D3C\r\r', 0x0d)).toEqual([
      { ecu: '7E8', data: hex('3C') },
      { ecu: '7E9', data: hex('3C') },
    ]);
  });

  it('reassembles a multi-frame 11-bit reply', () => {
    const raw = '7E8100B460100123456\r7E821789ABCDEF012\r\r';
    expect([...parseReply(raw, 6)].map(([ecu, payload]): [string | null, string] => [ecu, toHex(payload)])).toEqual([
      ['7E8', '460100123456789ABCDEF0'],
    ]);
  });

  it('ignores odd-length echo lines', () => {
    expect(parseMode01('010C1\r7E804410C1AF8\r\r', 0x0c)).toEqual([{ ecu: '7E8', data: hex('1AF8') }]);
  });
});

describe('golden fixtures from sample-drive', () => {
  const RUN = 'sample-drive';
  const head = loadRawLog(`${RUN}/head.raw.log`);
  const cruise = loadRawLog(`${RUN}/cruise.raw.log`);

  const reply = (log: RawLog, command: string): string => {
    const found = log.exchanges.find((e) => e.command === command);
    if (found?.reply == null) throw new Error(`no reply to ${command}`);
    return found.reply;
  };

  const Diagnostics = z.record(z.string(), z.object({ mode06: z.record(z.string(), z.string()).optional() }));

  it('decodes rpm from a single-frame 010C reply', () => {
    const answers = parseMode01('18DAF10E04410C1DF8', 0x0c);
    expect(answers).toHaveLength(1);
    const answer = answers[0];
    if (answer === undefined) throw new Error('no answer');
    expect(answer.ecu).toBe('0E');
    expect(toHex(answer.data)).toBe('1DF8');
    const hi = answer.data[0];
    const lo = answer.data[1];
    if (hi === undefined || lo === undefined) throw new Error('short data');
    expect((hi * 256 + lo) / 4).toBe(1918);
  });

  it('reassembles every Mode 06 reply the same way as diagnostics.json', () => {
    const diagnostics = Diagnostics.parse(
      JSON.parse(readFileSync(join(__dirname, '../../../test/fixtures/sample-drive/diagnostics.json'), 'utf8')),
    );
    const mode06 = diagnostics['0E']?.mode06;
    if (mode06 === undefined) throw new Error('diagnostics has no Mode 06 data for ECU 0E');
    const tested = new Set<string>();
    for (const exchange of head.exchanges) {
      const command = /^06([0-9A-F]{2})$/.exec(exchange.command);
      const mid = command?.[1];
      if (mid === undefined || exchange.reply === null) continue;
      const expected = mode06[mid];
      // 0600/0620/… are range probes; `obd-logger diag` keeps only the answering MIDs.
      if (expected === undefined) continue;
      const parsed = parseReply(exchange.reply, 6);
      expect([...parsed.keys()]).toEqual(['0E']);
      const payload = parsed.get('0E');
      if (payload === undefined) throw new Error(`no 0E payload for 06${mid}`);
      expect(toHex(payload)).toBe(expected);
      if (mid === '01') expect(payload).toHaveLength(37);
      tested.add(mid);
    }
    expect([...tested].sort()).toEqual(Object.keys(mode06).sort());
  });

  it('lists both ECUs for 0100 (0E first, as the fixture prints it)', () => {
    expect(parseMode01(reply(head, '0100'), 0x00)).toEqual([
      { ecu: '0E', data: hex('BE3FA813') },
      { ecu: '05', data: hex('98188003') },
    ]);
  });

  it('returns nothing for 0A (NO DATA)', () => {
    expect([...parseReply(reply(head, '0A'), 0x0a)]).toEqual([]);
  });

  it('splits the cruise multi-PID reply into rpm and speed', () => {
    const i = cruise.exchanges.findLastIndex((e) => e.command === '010C0D1');
    const last = cruise.exchanges[i];
    if (last?.reply == null) throw new Error('no reply to 010C0D1');
    const payload = parseReply(last.reply, 1).get('0E');
    if (payload === undefined) throw new Error('no 0E payload');
    const pairs = splitMode01(
      payload,
      new Map([
        [0x0c, 2],
        [0x0d, 1],
      ]),
    );
    expect(pairs.map((p) => [p.pid, toHex(p.data)])).toEqual([
      [0x0c, '1C34'],
      [0x0d, '33'],
    ]);
    const rpm = pairs[0];
    const speed = pairs[1];
    if (rpm === undefined || speed === undefined) throw new Error('short split');
    const rpmHi = rpm.data[0];
    const rpmLo = rpm.data[1];
    const kmh = speed.data[0];
    if (rpmHi === undefined || rpmLo === undefined || kmh === undefined) throw new Error('short data');
    expect((rpmHi * 256 + rpmLo) / 4).toBe(1805);
    expect(kmh).toBe(51);
  });

  it('parses every Mode 01/02/03/06/07/0A reply of both slices without throwing', () => {
    const exchanges = [...head.exchanges, ...cruise.exchanges].filter(
      (e) => e.reply !== null && /^(01|02|03|06|07|0A)/.test(e.command),
    );
    expect(exchanges.length).toBeGreaterThan(0);
    for (const exchange of exchanges) {
      if (exchange.reply === null) continue;
      const parsed = parseReply(exchange.reply, parseInt(exchange.command.slice(0, 2), 16));
      for (const ecu of parsed.keys()) expect(['0E', '05']).toContain(ecu);
    }
  });
});
