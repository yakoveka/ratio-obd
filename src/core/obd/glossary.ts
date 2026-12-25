/** Glossary entries: the shared text of a value together with what one car's profile knows about it. */

import type { Messages } from '../i18n/en';
import type { GlossaryText } from '../i18n/glossary.en';
import type { VehicleProfile } from '../vehicles/generic';
import { PIDS } from './pids';

/** Where a glossary line's claim comes from. */
export type GlossaryBasis = 'measured' | 'textbook' | 'hypothesis';

/** One claim about what is normal, with its basis. */
export interface GlossaryLine {
  text: string;
  basis: GlossaryBasis;
  /** Where a measured or hypothesis line comes from; `null` for textbook lines. */
  source: string | null;
}

/** A full glossary entry for one value on one car. */
export interface GlossaryEntry {
  name: string;
  label: string;
  what: string;
  /** Measured range first, then the profile's notes in order, then the textbook line. */
  lines: GlossaryLine[];
  outside: string | null;
}

/** The shared text of one value, or `undefined` when it has none. */
export const glossaryText = (name: string, m: Messages): GlossaryText | undefined => {
  const texts: Readonly<Record<string, GlossaryText>> = m.glossary;
  return texts[name];
};

const unitOf = (name: string, profile: VehicleProfile): string => {
  for (const pid of PIDS.values()) {
    if (pid.name === name) return pid.unit;
  }
  for (const read of profile.mode22) {
    for (const field of read.fields) {
      if (field.name === name) return field.unit;
    }
  }
  return '';
};

/**
 * Builds the glossary entry for one value on one car: the shared text with the car's measured range and notes.
 *
 * @param name - Value name, as used by `PIDS`, `GP5.mode22` or the derived `gear` and `engine_on`.
 * @param profile - The car the app is showing.
 * @param m - The texts to use.
 * @returns The entry, or `null` when the value has no glossary text.
 */
export const glossaryEntry = (name: string, profile: VehicleProfile, m: Messages): GlossaryEntry | null => {
  const text = glossaryText(name, m);
  if (text === undefined) return null;
  const lines: GlossaryLine[] = [];
  const range = profile.ranges[name];
  if (range !== undefined) {
    lines.push({
      text: m.seenRange(m.num.grouped(range.min), m.num.grouped(range.max), m.unit(unitOf(name, profile))),
      basis: 'measured',
      source: range.source,
    });
  }
  for (const note of profile.notes[name] ?? []) {
    lines.push({ text: note.text[m.lang], basis: note.basis, source: note.source });
  }
  if (text.textbook !== null) lines.push({ text: text.textbook, basis: 'textbook', source: null });
  return { name, label: text.label, what: text.what, lines, outside: text.outside };
};
