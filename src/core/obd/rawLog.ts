/**
 * Raw log lines: every exchange with the dongle as the Mac logger's `raw.log` records it.
 *
 * Port of `RecordingLink` from `tools/obd-logger/src/obd_logger/session.py`: a line per command sent and per reply
 * received, stamped with the time it happened, replies written as Python's `repr()` of the string. The read-only
 * whitelist is not re-checked here because `BleLink.send` already validates every command.
 */

import type { Link } from './session';

/** Direction marker of a raw.log line: command sent, reply received, logger note. */
export type RawDir = '>>' | '<<' | '!!';

/** Python's repr() of a str, as the logger writes replies. */
export const pyRepr = (s: string): string => {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === '\\') out += '\\\\';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === quote) out += `\\${ch}`;
    else if (code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0xa0))
      out += `\\x${code.toString(16).padStart(2, '0')}`;
    else out += ch;
  }
  return out + quote;
};

/** One raw.log line: `<t with 3 decimals> <dir> <text>`. */
export const rawLine = (t: number, dir: RawDir, text: string): string => `${t.toFixed(3)} ${dir} ${text}`;

/** Wraps `link` so every exchange is reported as two raw.log lines, stamped by `clock` (epoch seconds). */
export const recordingLink = (
  link: Link,
  onLine: (line: string) => void,
  clock: () => number = (): number => Date.now() / 1000,
): Link => ({
  send: async (cmd: string): Promise<string> => {
    onLine(rawLine(clock(), '>>', cmd));
    const reply = await link.send(cmd);
    onLine(rawLine(clock(), '<<', pyRepr(reply)));
    return reply;
  },
});
