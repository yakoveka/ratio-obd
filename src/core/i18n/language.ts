/** A language the app can run in. */
export type Language = 'en' | 'ru';

/** One text in every language, for data that carries its own wording, such as a vehicle profile. */
export type Localized = Readonly<Record<Language, string>>;

/** The app's language for the phone's language code: Russian for `ru`, English for anything else. */
export const pickLanguage = (code: string | null): Language => (code === 'ru' ? 'ru' : 'en');
