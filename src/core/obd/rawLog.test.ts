/**
 * Raw log lines: the `pyRepr` escapes, the line format, and a golden replay of the fixture's head slice through
 * {@link recordingLink}, which must reproduce the fixture's own `raw.log` lines byte for byte.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import type { Exchange } from '../../../test/fixtures';
import { loadRawLog } from '../../../test/fixtures';
import type { Link } from './session';
import { pyRepr, rawLine, recordingLink } from './rawLog';

describe('pyRepr', () => {
  it('quotes with single quotes and escapes CR', () => {
    expect(pyRepr('\r\rELM327 v2.3\r\r')).toBe("'\\r\\rELM327 v2.3\\r\\r'");
  });

  it("quotes with double quotes when the text holds a single quote only", () => {
    expect(pyRepr("it's")).toBe('"it\'s"');
  });

  it('keeps single quotes and escapes the single quote when the text holds both', () => {
    expect(pyRepr(`a'b"c`)).toBe("'a\\'b\"c'");
  });

  it('doubles a backslash', () => {
    expect(pyRepr('\\')).toBe("'\\\\'");
  });

  it('writes other control characters as two lowercase hex digits', () => {
    expect(pyRepr('\x01')).toBe("'\\x01'");
  });

  it('gives an empty string two quotes', () => {
    expect(pyRepr('')).toBe("''");
  });
});

describe('rawLine', () => {
  it('stamps the time with three decimals', () => {
    expect(rawLine(1794650234.33, '>>', 'ATZ')).toBe('1794650234.330 >> ATZ');
  });
});

const RUN = 'sample-drive';

const log = loadRawLog(`${RUN}/head.raw.log`);

const replies = log.exchanges.map((e: Exchange): string => {
  if (e.reply === null) throw new Error(`no reply to ${e.command}`);
  return e.reply;
});

const stamps: number[] = log.exchanges.flatMap((e: Exchange): number[] => {
  if (e.replyT === null) throw new Error(`no reply time for ${e.command}`);
  return [e.t, e.replyT];
});

const fixtureLines = readFileSync(join(__dirname, `../../../test/fixtures/${RUN}/head.raw.log`), 'utf8')
  .split('\n')
  .filter((line: string): boolean => /^\d+\.\d+ (>>|<<) /.test(line));

describe('golden replay of the head slice', () => {
  let sent = 0;
  let stamp = 0;
  const lines: string[] = [];

  const fake: Link = {
    send: async (): Promise<string> => {
      const reply = replies[sent];
      sent += 1;
      if (reply === undefined) throw new Error('more commands than logged exchanges');
      return reply;
    },
  };

  const clock = (): number => {
    const t = stamps[stamp];
    stamp += 1;
    if (t === undefined) throw new Error('clock read more often than logged times');
    return t;
  };

  const link = recordingLink(fake, (line: string): void => {
    lines.push(line);
  }, clock);

  it('reproduces the logged exchanges in order', async () => {
    for (const exchange of log.exchanges) await link.send(exchange.command);
    expect(lines).toEqual(fixtureLines);
  });
});

describe('a losing link', () => {
  it('reports the command, no reply, and rejects with the same error', async () => {
    const lines: string[] = [];
    const error = new Error('link lost');
    const link = recordingLink(
      {
        send: async (): Promise<string> => {
          throw error;
        },
      },
      (line: string): void => {
        lines.push(line);
      },
      (): number => 5,
    );
    await expect(link.send('ATZ')).rejects.toBe(error);
    expect(lines).toEqual(['5.000 >> ATZ']);
  });
});
