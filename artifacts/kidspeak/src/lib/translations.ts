import { en, type Translations } from "./translations.en";

export type Language = "en" | "ar";
export type { Translations };

const cache: Partial<Record<Language, Translations>> = { en };
const inflight: Partial<Record<Language, Promise<Translations>>> = {};

export function getCachedTranslations(lang: Language): Translations {
  return cache[lang] ?? en;
}

export async function loadTranslations(lang: Language): Promise<Translations> {
  const existing = cache[lang];
  if (existing) return existing;

  const pending = inflight[lang];
  if (pending) return pending;

  const promise = (
    lang === "ar"
      ? import("./translations.ar").then((m) => m.ar as unknown as Translations)
      : Promise.resolve(en)
  )
    .then((dict) => {
      cache[lang] = dict;
      delete inflight[lang];
      return dict;
    })
    .catch((err) => {
      delete inflight[lang];
      throw err;
    });

  inflight[lang] = promise;
  return promise;
}

export const defaultTranslations: Translations = en;
