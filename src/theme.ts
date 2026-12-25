/**
 * The "Ratio" theme: aubergine ground, and two colours that always mean the same thing — orange for the engine, ice
 * blue for electric.
 */

import { LANGUAGE } from './i18n';

/** Colours by role. `app.json` and the scan report repeat a few of them, because neither can import this file. */
export const COLORS = {
  ground: '#25142E',
  raised: '#38224A',
  /** Dims the screen behind a sheet. */
  backdrop: 'rgba(20,8,27,0.7)',
  /** Rays and other quiet lines. */
  line: '#7A5A8C',
  text: '#F8ECF2',
  muted: '#BDA3C2',
  engine: '#FF9E5E',
  electric: '#8FE3F2',
  watch: '#FFD84D',
  error: '#FF8A9B',
} as const;

/** Saira has no Cyrillic letters, so Russian uses Exo 2 for everything, digits included. */
const FAMILY = LANGUAGE === 'ru' ? 'Exo2' : 'Saira';

/**
 * The app's font, embedded by the `expo-font` plugin in `app.json`; iOS finds a font by its PostScript name. The weight
 * is in the name: never add `fontWeight`.
 */
export const FONTS = {
  regular: `${FAMILY}-Regular`,
  medium: `${FAMILY}-Medium`,
  semibold: `${FAMILY}-SemiBold`,
} as const;

/** Space between a screen's content and its sides. */
export const GUTTER = 24;
