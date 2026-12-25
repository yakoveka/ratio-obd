import { readFileSync } from 'fs';
import { join } from 'path';
import { gunzipSync } from 'zlib';
import { z } from 'zod';

const FIXTURES_DIR = join(__dirname, 'fixtures');

/** One command sent to the dongle and the raw reply it got, as the logger's `raw.log` records them. */
export interface Exchange {
  t: number;
  command: string;
  reply: string | null;
  /** When the reply arrived. Rows decoded from it are stamped between this and the next command's `t`. */
  replyT: number | null;
}

/** A logger note (`!!` line), e.g. the probe results. */
export interface Note {
  t: number;
  text: string;
}

export interface RawLog {
  exchanges: Exchange[];
  notes: Note[];
}

// The logger writes replies with Python's repr(): quoted, with \r, \n, \\ and the quote escaped.
const unrepr = (quoted: string): string =>
  quoted.slice(1, -1).replace(/\\(r|n|\\|'|")/g, (_m: string, c: string): string =>
    c === 'r' ? '\r' : c === 'n' ? '\n' : c,
  );

/** Parses a fixture `raw.log` (`<t> >> <cmd>`, `<t> << <reply repr>`, `<t> !! <note>`). */
export const loadRawLog = (path: string): RawLog => {
  const exchanges: Exchange[] = [];
  const notes: Note[] = [];
  for (const line of readFileSync(join(FIXTURES_DIR, path), 'utf8').split('\n')) {
    const m = /^(\d+\.\d+) (>>|<<|!!) (.*)$/.exec(line);
    if (m === null) continue;
    const [, t, dir, rest] = m as unknown as [string, string, string, string];
    if (dir === '>>') exchanges.push({ t: Number(t), command: rest, reply: null, replyT: null });
    else if (dir === '!!') notes.push({ t: Number(t), text: rest });
    else {
      const last = exchanges.at(-1);
      if (last === undefined || last.reply !== null) throw new Error(`reply without a command: ${line}`);
      last.reply = unrepr(rest);
      last.replyT = Number(t);
    }
  }
  return { exchanges, notes };
};

const ReadingRow = z.object({
  t: z.coerce.number(),
  ecu: z.string().regex(/^[0-9A-F]{2}$/),
  pid: z.string().regex(/^[0-9A-F]{2}$/),
  name: z.string().min(1),
  value: z.coerce.number(),
  unit: z.string(),
});
export type ReadingRow = z.infer<typeof ReadingRow>;

/** Parses `readings.csv` text (header `t,ecu,pid,name,value,unit`; Python's csv module writes CRLF). */
const parseReadingsCsv = (text: string): ReadingRow[] => {
  const [header, ...rows] = text.trim().split(/\r?\n/);
  if (header !== 't,ecu,pid,name,value,unit') throw new Error(`unexpected header: ${header}`);
  return rows.map((row: string): ReadingRow => {
    const [t, ecu, pid, name, value, unit] = row.split(',');
    return ReadingRow.parse({ t, ecu, pid, name, value, unit });
  });
};

/** Parses a fixture `readings.csv`. */
export const loadReadings = (path: string): ReadingRow[] =>
  parseReadingsCsv(readFileSync(join(FIXTURES_DIR, path), 'utf8'));

/** Parses a gzipped whole-drive fixture `readings.csv.gz`. */
export const loadReadingsGz = (path: string): ReadingRow[] =>
  parseReadingsCsv(gunzipSync(readFileSync(join(FIXTURES_DIR, path))).toString('utf8'));

const Supported = z.record(z.string().regex(/^[0-9A-F]{2}$/), z.array(z.string().regex(/^[0-9A-F]{2}$/)));
export type Supported = z.infer<typeof Supported>;

/** Parses a fixture `supported.json` (`{"0E": ["01", …], "05": […]}`). */
export const loadSupported = (path: string): Supported =>
  Supported.parse(JSON.parse(readFileSync(join(FIXTURES_DIR, path), 'utf8')));
