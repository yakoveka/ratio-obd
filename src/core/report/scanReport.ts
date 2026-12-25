/**
 * The scan report: titled sections of plain lines, and the same report as one self-contained HTML file.
 *
 * No verdict anywhere: the report lists what the control units said and leaves the reading to the person holding it.
 */

import type { Messages } from '../i18n/en';
import {
  DEFAULT_UNIT_SYSTEM,
  convertReading,
  formatDistance,
  type UnitSystem,
} from '../i18n/units';
import type { Monitor } from '../obd/diagnostics';
import { formatDtc } from '../obd/dtc';
import { glossaryText } from '../obd/glossary';
import type { ScanResult } from '../obd/scan';
import type { VehicleProfile } from '../vehicles/generic';

/** One line of the report. */
export interface ScanLine {
  label: string;
  value: string;
  note: string | null;
}

/** One titled block of the report. */
export interface ScanSection {
  title: string;
  note: string | null;
  lines: ScanLine[];
}

const pad2 = (n: number): string => n.toString().padStart(2, '0');

/** Local `YYYY-MM-DD HH:MM` of an ISO 8601 timestamp, from the device's own clock. */
const localDateTime = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(
    d.getMinutes(),
  )}`;
};

const codes = (list: readonly string[], m: Messages): string =>
  list.length === 0 ? m.report.faults.none : list.map((code: string): string => formatDtc(code, m)).join('; ');

const light = (mil: boolean | undefined, m: Messages): string =>
  mil === undefined ? m.report.notReported : mil ? m.report.faults.on : m.report.faults.off;

const scanSection = (r: ScanResult, profile: VehicleProfile, m: Messages): ScanSection => ({
  title: m.report.scan.title,
  note: null,
  lines: [
    { label: m.report.scan.readAt, value: `${localDateTime(r.readAt)} (UTC ${r.readAt})`, note: null },
    { label: m.report.scan.profile, value: profile.name, note: null },
  ],
});

const ecuSection = (r: ScanResult, profile: VehicleProfile, m: Messages): ScanSection => ({
  title: m.report.ecus.title,
  note: null,
  lines: r.ecus.map((ecu): ScanLine => {
    const role = profile.ecus.find((e): boolean => e.address === ecu)?.role;
    const supported = m.report.ecus.supported(r.supportedCount[ecu] ?? 0);
    return {
      label: m.report.ecu(ecu),
      value: role === undefined ? supported : `${role[m.lang]} · ${supported}`,
      note: null,
    };
  }),
});

const faultSection = (r: ScanResult, m: Messages): ScanSection => ({
  title: m.report.faults.title,
  note: null,
  lines: r.ecus.flatMap((ecu): ScanLine[] => {
    const entry = r.diagnostics[ecu];
    if (entry === undefined) return [];
    const dtc = entry.freeze_frame?.dtc ?? null;
    // PID 01's count outlives a Mode 03 reply lost to a bus error, which leaves the list short or empty.
    const count = entry.dtc_count ?? 0;
    const listed = codes(entry.stored, m);
    const stored = count > entry.stored.length ? m.report.faults.incomplete(listed, count) : listed;
    return [
      {
        label: m.report.ecu(ecu),
        value: m.report.faults.line(light(entry.mil, m), stored, codes(entry.pending, m), codes(entry.permanent, m)),
        note: dtc === null ? null : m.report.faults.freezeFrame(formatDtc(dtc, m)),
      },
    ];
  }),
});

const readinessSection = (r: ScanResult, m: Messages): ScanSection => ({
  title: m.report.readiness.title,
  note: m.report.readiness.note,
  lines: r.ecus.map((ecu): ScanLine => {
    const readiness = r.diagnostics[ecu]?.readiness;
    if (readiness === undefined) return { label: m.report.ecu(ecu), value: m.report.notReported, note: null };
    const available = Object.entries(readiness).filter(([, monitor]: [string, Monitor]): boolean => monitor.available);
    const incomplete = available
      .filter(([, monitor]: [string, Monitor]): boolean => !monitor.complete)
      .map(([name]: [string, Monitor]): string => m.report.readiness.monitor(name));
    return {
      label: m.report.ecu(ecu),
      value: m.report.readiness.line(available.length - incomplete.length, available.length, incomplete),
      note: null,
    };
  }),
});

const distanceSection = (r: ScanResult, m: Messages, units: UnitSystem): ScanSection => {
  const lines = r.values
    .filter((v): boolean => v.pid === 0x31)
    .map(
      (v): ScanLine => ({
        label: m.report.ecu(v.ecu),
        value: formatDistance(v.value, units, m, 0),
        note: null,
      }),
    );
  return {
    title: m.report.distance.title,
    note: m.report.distance.note,
    lines: lines.length === 0 ? [{ label: m.report.distance.missing, value: '—', note: null }] : lines,
  };
};

const valuesSection = (r: ScanResult, profile: VehicleProfile, m: Messages, units: UnitSystem): ScanSection => {
  const noted = new Set<string>();
  return {
    title: m.report.values.title,
    note: m.report.values.note,
    lines: r.values
      .filter((v): boolean => v.pid !== 0x31)
      .map((v): ScanLine => {
        // Only facts measured on this car; hypotheses stay in the in-app glossary, not in a report handed to others.
        // A value read from both ECUs carries its note once, on the first.
        const note = noted.has(v.name)
          ? null
          : (profile.notes[v.name]?.find((n): boolean => n.basis === 'measured')?.text[m.lang] ?? null);
        noted.add(v.name);
        const converted = convertReading(v.value, v.unit, units);
        return {
          label: m.report.values.label(glossaryText(v.name, m)?.label ?? v.name, v.ecu),
          value: `${m.num.fixed(converted.value, 1)} ${m.unit(converted.unit)}`,
          note,
        };
      }),
  };
};

const batterySection = (m: Messages): ScanSection => ({
  title: m.report.battery.title,
  note: null,
  lines: [{ label: m.report.battery.label, value: m.report.battery.value, note: m.report.battery.note }],
});

const infoSection = (r: ScanResult, m: Messages): ScanSection => {
  const t = m.report.info;
  const lines: ScanLine[] = [];
  for (const ecu of r.ecus) {
    const entry = r.info[ecu];
    if (entry === undefined) continue;
    if (entry.vin !== null) lines.push({ label: t.chassis(ecu), value: entry.vin, note: null });
    if (entry.calibrationIds.length > 0) {
      lines.push({ label: t.calibration(ecu), value: entry.calibrationIds.join(', '), note: null });
    }
    if (entry.ecuName !== null) lines.push({ label: t.name(ecu), value: entry.ecuName, note: null });
  }
  return {
    title: t.title,
    note: t.note,
    lines: lines.length === 0 ? [{ label: t.missing, value: t.missingValue, note: null }] : lines,
  };
};

/**
 * The report as titled sections, in reading order.
 *
 * @param r - What the scan read.
 * @param profile - The car the scan ran on.
 * @param m - The texts to use.
 */
export const scanSections = (
  r: ScanResult,
  profile: VehicleProfile,
  m: Messages,
  units: UnitSystem = DEFAULT_UNIT_SYSTEM,
): ScanSection[] => [
  scanSection(r, profile, m),
  ecuSection(r, profile, m),
  faultSection(r, m),
  readinessSection(r, m),
  distanceSection(r, m, units),
  valuesSection(r, profile, m, units),
  ...(profile.mode22.length > 0 ? [batterySection(m)] : []),
  infoSection(r, m),
];

/** Escapes the five HTML-significant characters so no stored text can open a tag. */
const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c: string): string => `&#${c.charCodeAt(0)};`);

/** The app's aubergine on white: the file is read in daylight and printed, so it stays light. System fonts only. */
const STYLE = [
  'body{margin:0 auto;padding:1.5rem 1.25rem;max-width:40rem;background:#fff;color:#25142e;font-family:-apple-system,BlinkMacSystemFont,sans-serif;line-height:1.45;font-variant-numeric:tabular-nums}',
  'h1{font-size:1.75rem;line-height:1.2;margin:0;padding-bottom:.75rem;border-bottom:4px solid #ff9e5e}',
  'h2{font-size:1.15rem;margin:0 0 .4rem}',
  'section{margin-top:1.75rem;break-inside:avoid}',
  'table{width:100%;border-collapse:collapse}',
  'th{text-align:left;vertical-align:top;font-weight:400;color:#6b4f7a;width:45%;padding:.3rem .75rem .3rem 0}',
  'td{vertical-align:top;font-weight:600;padding:.3rem 0;overflow-wrap:anywhere}',
  '.note{color:#6b4f7a;font-size:.85rem;font-weight:400;margin:.25rem 0 0}',
  'footer{color:#6b4f7a;font-size:.85rem;margin:2rem 0 1rem}',
].join('');

/**
 * The whole report as one HTML document: inline CSS only, no script, no external URL, readable on a phone.
 *
 * @param r - What the scan read.
 * @param profile - The car the scan ran on.
 * @param m - The texts to use.
 */
export const scanHtml = (
  r: ScanResult,
  profile: VehicleProfile,
  m: Messages,
  units: UnitSystem = DEFAULT_UNIT_SYSTEM,
): string => {
  const date = localDateTime(r.readAt);
  const sections = scanSections(r, profile, m, units)
    .map((section: ScanSection): string => {
      const note = section.note === null ? '' : `<p class="note">${escapeHtml(section.note)}</p>`;
      const rows = section.lines
        .map((line: ScanLine): string => {
          const lineNote = line.note === null ? '' : `<div class="note">${escapeHtml(line.note)}</div>`;
          return `<tr><th>${escapeHtml(line.label)}</th><td>${escapeHtml(line.value)}${lineNote}</td></tr>`;
        })
        .join('');
      return `<section><h2>${escapeHtml(section.title)}</h2>${note}<table>${rows}</table></section>`;
    })
    .join('');
  return (
    `<!doctype html><html lang="${m.lang}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(m.report.documentTitle(date))}</title><style>${STYLE}</style></head><body>` +
    `<h1>${escapeHtml(m.report.heading)}</h1>${sections}<footer>${escapeHtml(m.report.footer(date))}</footer></body></html>`
  );
};
