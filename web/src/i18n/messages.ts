import { decodeOptions, getReactI18nCache, gtFallback, type useMessages } from "gt-react";
import { DEFAULT_LOCALE } from "./locales";

type MessageResolver = ReturnType<typeof useMessages>;

let activeLocale = DEFAULT_LOCALE;

/** The runtime calls this once the locale's catalog is in GT's cache. */
export function setActiveLocale(locale: string) {
  activeLocale = locale;
}

function resolve(message: string, variables: Parameters<MessageResolver>[1] = {}): string {
  const decoded = decodeOptions(message);
  const options = typeof decoded?.$_source === "string" ? decoded : variables;
  const source = typeof decoded?.$_source === "string" ? decoded.$_source : message;
  // English never touches GT, so this also runs in tests where GT was never initialized.
  const target = activeLocale === DEFAULT_LOCALE ? undefined : getReactI18nCache().lookupTranslation(activeLocale, source, { ...options, $format: "ICU" });
  return typeof target === "string"
    ? gtFallback(target, { ...options, $locale: activeLocale, $_fallback: source })
    : gtFallback(source, { ...options, $locale: DEFAULT_LOCALE });
}

/**
 * Resolves a `msg()` string in the current language at call time, in render and outside React alike
 * (toasts, stores). Screens re-render on a switch through `useI18n()`.
 */
export const m = ((message, variables) => typeof message === "string" ? resolve(message, variables) : message) as MessageResolver;
