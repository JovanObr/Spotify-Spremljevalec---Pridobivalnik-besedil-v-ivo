// Interface language. Chosen on the Settings page and kept per browser;
// changing it reloads the page, so every text is swapped at once.

import { readStored, writeStored } from "./storage";

export type UiLanguage = "en" | "sl";

export const UI_LANGUAGES: { code: UiLanguage; name: string }[] = [
  { code: "en", name: "English" },
  { code: "sl", name: "Slovenščina" },
];

const KEY = "sc.ui.language";

/** The saved choice, else Slovenian for a Slovenian browser, else English. */
export function detectUiLanguage(
  saved: string | null = readStored(KEY),
  browser: string = typeof navigator === "undefined" ? "en" : navigator.language,
): UiLanguage {
  if (saved === "en" || saved === "sl") return saved;
  return browser.toLowerCase().startsWith("sl") ? "sl" : "en";
}

export const uiLanguage: UiLanguage = detectUiLanguage();

/** For dates and numbers (Intl, toLocaleString). */
export const LOCALE = uiLanguage === "sl" ? "sl-SI" : "en-GB";

if (typeof document !== "undefined") document.documentElement.lang = uiLanguage;

export function setUiLanguage(language: UiLanguage) {
  if (language === uiLanguage) return;
  writeStored(KEY, language);
  window.location.reload();
}
