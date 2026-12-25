import { M } from '../i18n';

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** A stored UTC timestamp as the phone's local "14 November, 12:15", with the year when it is not `now`'s. */
export const tripDate = (iso: string, now: Date = new Date()): string => {
  const d = new Date(iso);
  const year = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${M.months[d.getMonth()] ?? ''}${year}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

/** A moment as the phone's local "17 Nov", for a chart axis. */
export const shortDate = (atMs: number): string => {
  const d = new Date(atMs);
  return `${d.getDate()} ${(M.months[d.getMonth()] ?? '').slice(0, 3)}`;
};
