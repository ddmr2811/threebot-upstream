import { useSyncExternalStore } from "react";
import { getTranslationsSnapshot, initializeGTSPA } from "gt-react";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, SYSTEM_LANGUAGE, resolveLocale } from "./locales";
import { setActiveLocale } from "./messages";

// T3 Code keeps its language in each client (local storage or the desktop app), where Threebot can't
// read it, so Threebot follows the browser unless you pick a language here. Per device, like T3.
const LANGUAGE_KEY = "threebot.language";

export type I18nSnapshot = { language: string; locale: string };

// Catalogs already in GT's cache, which `m()` reads.
const loaded = new Set([DEFAULT_LOCALE]);
const listeners = new Set<() => void>();
let snapshot: I18nSnapshot = { language: SYSTEM_LANGUAGE, locale: DEFAULT_LOCALE };
let requested = SYSTEM_LANGUAGE;

function savedLanguage() {
  try { return localStorage.getItem(LANGUAGE_KEY) || SYSTEM_LANGUAGE; } catch { return SYSTEM_LANGUAGE; }
}

async function apply(language: string) {
  requested = language;
  const locale = resolveLocale(language, navigator.languages ?? [navigator.language]);
  if (!loaded.has(locale)) {
    const catalog = (await getTranslationsSnapshot(locale))[locale];
    // A failed load leaves English showing and is retried on the next switch.
    if (catalog && Object.keys(catalog).length) loaded.add(locale);
  }
  // A later switch won the race while this catalog loaded.
  if (requested !== language) return;
  const shown = loaded.has(locale) ? locale : DEFAULT_LOCALE;
  snapshot = { language, locale: shown };
  setActiveLocale(shown);
  document.documentElement.lang = shown;
  for (const listener of listeners) listener();
}

/** Resolves once the saved language's catalog is ready, so the first paint is already translated. */
export function startI18n(): Promise<void> {
  void initializeGTSPA({
    defaultLocale: DEFAULT_LOCALE,
    locales: [...SUPPORTED_LOCALES],
    locale: DEFAULT_LOCALE,
    // English is the source text, so it never loads a chunk.
    loadTranslations: async (locale: string) => locale === DEFAULT_LOCALE ? {} : (await import(`./translations/${locale}.json`)).default,
    // GT's default drops a catalog from its cache after 60 s; `m()` reads that cache.
    cacheExpiryTime: null,
  });
  window.addEventListener("languagechange", () => { if (requested === SYSTEM_LANGUAGE) void apply(SYSTEM_LANGUAGE); });
  return apply(savedLanguage()).catch(() => {});
}

export function setLanguage(language: string) {
  try { if (language === SYSTEM_LANGUAGE) localStorage.removeItem(LANGUAGE_KEY); else localStorage.setItem(LANGUAGE_KEY, language); } catch { /* Storage may be unavailable; it still switches for this visit. */ }
  return apply(language);
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getSnapshot = () => snapshot;
/** Re-renders the caller on a language switch. `m()` reads the language at render, so this is all a screen needs. */
export const useI18n = () => useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
