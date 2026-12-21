import { useCallback, useState } from "react";

import { uiLanguage } from "./locale";
import { readStored as read, writeStored as write } from "./storage";

/** Languages offered for lyrics translation (names go straight into the AI prompt). */
export const TRANSLATION_LANGUAGES = [
  "Slovenian",
  "English",
  "German",
  "Croatian",
  "Serbian",
  "Italian",
  "French",
  "Spanish",
  "Portuguese",
  "Polish",
  "Czech",
  "Dutch",
  "Swedish",
  "Japanese",
  "Korean",
  "Chinese",
] as const;

// ISO codes, to show each language's name in the interface language
const LANGUAGE_CODES: Record<string, string> = {
  Slovenian: "sl", English: "en", German: "de", Croatian: "hr", Serbian: "sr",
  Italian: "it", French: "fr", Spanish: "es", Portuguese: "pt", Polish: "pl",
  Czech: "cs", Dutch: "nl", Swedish: "sv", Japanese: "ja", Korean: "ko", Chinese: "zh",
};

/** "Slovenian" as the interface says it ("slovenščina" in Slovenian). */
export function displayLanguage(name: string): string {
  const code = LANGUAGE_CODES[name];
  if (!code || uiLanguage === "en") return name;
  try {
    return new Intl.DisplayNames([uiLanguage], { type: "language" }).of(code) ?? name;
  } catch {
    return name;
  }
}

export const LANGUAGE_KEY = "sc.translation.language";
const ENABLED_KEY = "sc.translation.enabled";

/** The browser's language if we offer it (and it isn't English), else Slovenian. */
function defaultLanguage(): string {
  try {
    const code = navigator.language.split("-")[0];
    const name = new Intl.DisplayNames(["en"], { type: "language" }).of(code);
    const match = TRANSLATION_LANGUAGES.find((language) => language === name);
    if (match && match !== "English") return match;
  } catch {
    // Old browser: fall through
  }
  return "Slovenian";
}

/** Whether translation is on and into which language; remembered per browser. */
export function useTranslationSettings() {
  const [language, setLanguageState] = useState(() => {
    const saved = read(LANGUAGE_KEY);
    return saved && (TRANSLATION_LANGUAGES as readonly string[]).includes(saved)
      ? saved
      : defaultLanguage();
  });
  const [enabled, setEnabledState] = useState(() => read(ENABLED_KEY) === "1");

  const setLanguage = useCallback((next: string) => {
    setLanguageState(next);
    write(LANGUAGE_KEY, next);
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    write(ENABLED_KEY, next ? "1" : "0");
  }, []);

  return { language, enabled, setLanguage, setEnabled };
}
