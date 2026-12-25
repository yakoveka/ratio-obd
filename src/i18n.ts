import { getLocales } from 'expo-localization';
import { EN, type Messages } from './core/i18n/en';
import { pickLanguage, type Language } from './core/i18n/language';
import { RU } from './core/i18n/ru';

/** The app's language, read once: iOS restarts the app when its language changes. */
export const LANGUAGE: Language = pickLanguage(getLocales()[0].languageCode);

const MESSAGES: Readonly<Record<Language, Messages>> = { en: EN, ru: RU };

/** The texts in the app's language, fixed at start. `core/` never imports this: it takes `Messages` as a parameter. */
export const M: Messages = MESSAGES[LANGUAGE];
