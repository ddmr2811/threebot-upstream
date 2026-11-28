import gtConfig from "../../gt.config.json";

export const DEFAULT_LOCALE = gtConfig.defaultLocale;
export const SUPPORTED_LOCALES: readonly string[] = [DEFAULT_LOCALE, ...gtConfig.locales];
export const SYSTEM_LANGUAGE = "system";

// Shown in their own language so anyone can find theirs from any UI language.
const NATIVE_LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  en: "English",
  de: "Deutsch",
  es: "Español",
  fr: "Français",
  ja: "日本語",
  ko: "한국어",
  pl: "Polski",
  "pt-BR": "Português (Brasil)",
  ru: "Русский",
  sv: "Svenska",
  zh: "中文（简体）",
};

export const nativeLanguageName = (locale: string) => NATIVE_LANGUAGE_NAMES[locale] ?? locale;

// Our `zh` is Simplified, so Traditional tags only match an exact locale.
const TRADITIONAL_CHINESE = /^zh[-_](hant|tw|hk|mo)\b/;

/** The saved choice to a catalog: "system" and unknown values follow the browser's languages, then English. */
export function resolveLocale(language: string, browserLocales: readonly string[]): string {
  if (SUPPORTED_LOCALES.includes(language)) return language;
  for (const tag of browserLocales) {
    const normalized = tag.trim().toLowerCase();
    const exact = SUPPORTED_LOCALES.find((locale) => locale.toLowerCase() === normalized);
    if (exact) return exact;
    if (TRADITIONAL_CHINESE.test(normalized)) continue;
    const base = SUPPORTED_LOCALES.find((locale) => locale.toLowerCase() === normalized.split(/[-_]/)[0]);
    if (base) return base;
  }
  return DEFAULT_LOCALE;
}
