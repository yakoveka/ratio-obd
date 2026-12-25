/**
 * ELM327 reply parsing: ISO-TP frames per ECU, Mode 01 payloads, multi-PID splitting.
 *
 * Port of `parse_reply` / `parse_mode01` / `split_mode01` from `tools/obd-logger/src/obd_logger/elm.py`.
 */

/** Dongle and bus error lines: the request produced an error instead of data. */
export const ELM_ERRORS: ReadonlySet<string> = new Set([
  'UNABLE TO CONNECT',
  'CAN ERROR',
  'BUFFER FULL',
  'BUS BUSY',
  'BUS ERROR',
  'DATA ERROR',
  'STOPPED',
  '?',
]);

/** The dongle or bus reported an error instead of data. */
export class ElmError extends Error {
  constructor(line: string) {
    super(line);
    this.name = 'ElmError';
  }
}

// ATH1, spaces off. 29-bit CAN (the GP5): 8 hex id with the source address last, then the ISO-TP frame; even length.
const HEADERED = /^[0-9A-F]{6}([0-9A-F]{2})([0-9A-F]+)$/;
// 11-bit CAN (e.g. 7E8): 3 hex id, then the ISO-TP frame; odd length. The whole id is the ECU.
const HEADERED_11 = /^([0-9A-F]{3})([0-9A-F]+)$/;
const EVEN_HEX = /^(?:[0-9A-F]{2})+$/;

interface PendingMessage {
  buf: Uint8Array;
  /** Declared message length, 12 bits from the first frame. */
  length: number;
  /** Sequence number expected in the next consecutive frame. */
  seq: number;
}

const hexToBytes = (hex: string): Uint8Array => {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
};

const concat = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};

/**
 * Returns the full ISO-TP payload (starting with the response SID `0x40 + mode`) per ECU, in order of first appearance.
 *
 * Handles ATH1 single/first/consecutive frames (source address = last id byte) and headerless ATH0 lines; messages
 * that never complete are dropped. Raises {@link ElmError} on known dongle/bus errors.
 *
 * Deviation from the Python logger: a headerless line that is not even-length hex is skipped; the logger would raise.
 * Second deviation: 11-bit replies (odd-length lines, e.g. `7E8064100…`) are parsed with the 3-hex id as the ECU;
 * the logger only reads 29-bit.
 */
export const parseReply = (raw: string, mode: number): Map<string | null, Uint8Array> => {
  const sid = 0x40 + mode;
  const prefix = sid.toString(16).toUpperCase().padStart(2, '0');
  const out = new Map<string | null, Uint8Array>();
  const pending = new Map<string, PendingMessage>();
  for (const rawLine of raw.split(/[\r\n]+/)) {
    let line = rawLine.trim().toUpperCase();
    if (ELM_ERRORS.has(line)) throw new ElmError(line);
    line = line.replaceAll(' ', '');
    if (line.startsWith(prefix)) {
      // ATH0: no header, so the SID itself starts the line.
      if (EVEN_HEX.test(line)) out.set(null, hexToBytes(line));
      continue;
    }
    const m = (line.length % 2 === 1 ? HEADERED_11 : HEADERED).exec(line);
    if (m === null) continue;
    const ecu = m[1];
    const frame = m[2];
    if (ecu === undefined || frame === undefined) continue;
    if (frame.length % 2 === 1) continue;
    const kind = frame.charAt(0);
    if (kind === '0') {
      // Single frame: second nibble = payload length.
      const length = parseInt(frame.charAt(1), 16);
      if (length < 1 || length > 7) continue;
      out.set(ecu, hexToBytes(frame.slice(2, 2 + 2 * length)));
    } else if (kind === '1') {
      // First frame: next 3 nibbles = 12-bit length.
      pending.set(ecu, { buf: hexToBytes(frame.slice(4)), length: parseInt(frame.slice(1, 4), 16), seq: 1 });
    } else if (kind === '2') {
      // Consecutive frame: second nibble = sequence number.
      const state = pending.get(ecu);
      if (state === undefined) continue;
      if (parseInt(frame.charAt(1), 16) !== state.seq) {
        pending.delete(ecu);
        continue;
      }
      const buf = concat(state.buf, hexToBytes(frame.slice(2)));
      if (buf.length >= state.length) {
        out.set(ecu, buf.slice(0, state.length));
        pending.delete(ecu);
      } else {
        pending.set(ecu, { buf, length: state.length, seq: (state.seq + 1) % 16 });
      }
    }
  }
  const result = new Map<string | null, Uint8Array>();
  for (const [ecu, payload] of out) {
    if (payload.length > 0 && payload[0] === sid) result.set(ecu, payload);
  }
  return result;
};

/** One ECU's Mode 01 answer: the source address (`null` for ATH0) and the data after `<SID> <pid>`. */
export interface Mode01Answer {
  ecu: string | null;
  data: Uint8Array;
}

/**
 * Returns an answer for every ECU that answered Mode 01 `pid`.
 *
 * Handles both ATH1 (`18DAF10E04410C1AF8` → ecu `0E`; 11-bit `7E804410C1AF8` → ecu `7E8`) and ATH0 (`410C1AF8`,
 * ecu = null).
 * Raises {@link ElmError} on known dongle/bus errors; `NO DATA` yields an empty array.
 */
export const parseMode01 = (raw: string, pid: number): Mode01Answer[] => {
  const out: Mode01Answer[] = [];
  for (const [ecu, payload] of parseReply(raw, 0x01)) {
    if (payload.length >= 2 && payload[1] === pid) out.push({ ecu, data: payload.slice(2) });
  }
  return out;
};

/** One PID and its data bytes, as walked out of a multi-PID Mode 01 payload. */
export interface PidData {
  pid: number;
  data: Uint8Array;
}

/**
 * Walks a full Mode 01 payload (`41 <pid> <data> …`) into pid/data pairs.
 *
 * Stops at an unknown PID or at data shorter than its declared size.
 */
export const splitMode01 = (payload: Uint8Array, sizes: ReadonlyMap<number, number>): PidData[] => {
  const out: PidData[] = [];
  let i = 1;
  while (i < payload.length) {
    const pid = payload[i];
    if (pid === undefined) break;
    const n = sizes.get(pid);
    if (n === undefined || i + 1 + n > payload.length) break;
    out.push({ pid, data: payload.slice(i + 1, i + 1 + n) });
    i += 1 + n;
  }
  return out;
};
