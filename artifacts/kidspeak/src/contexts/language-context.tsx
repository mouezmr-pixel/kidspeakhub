// @refresh reset
import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import {
  getCachedTranslations,
  loadTranslations,
  type Language,
  type Translations,
} from "@/lib/translations";

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: Translations;
  isRTL: boolean;
  pupilLabel: string;
  setPupilLabel: (en: string, ar: string) => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readStoredLanguage(): Language {
  try {
    return localStorage.getItem("ks-language") === "ar" ? "ar" : "en";
  } catch {
    return "en";
  }
}

export function LanguageProvider({
  children,
  fetchSettings = true,
}: {
  children: ReactNode;
  fetchSettings?: boolean;
}) {
  const [language, setLanguageState] = useState<Language>(readStoredLanguage);
  const [t, setT] = useState<Translations>(() => getCachedTranslations(language));
  const [pupilLabelEn, setPupilLabelEn] = useState("Pupils");
  const [pupilLabelAr, setPupilLabelArState] = useState("التلاميذ");

  const isRTL = language === "ar";
  const pupilLabel = language === "ar" ? pupilLabelAr : pupilLabelEn;

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem("ks-language", lang);
    } catch {
      // Ignore storage access errors in restricted contexts
    }
    setT(getCachedTranslations(lang));
  };

  useEffect(() => {
    let cancelled = false;
    setT(getCachedTranslations(language));
    loadTranslations(language)
      .then((dict) => {
        if (!cancelled) setT(dict);
      })
      .catch(() => {
        // Fallback to cached/default English dictionary on transient load error
      });
    return () => {
      cancelled = true;
    };
  }, [language]);

  const setPupilLabel = (en: string, ar: string) => {
    setPupilLabelEn(en || "Pupils");
    setPupilLabelArState(ar || "التلاميذ");
  };

  useEffect(() => {
    document.documentElement.dir = isRTL ? "rtl" : "ltr";
    document.documentElement.lang = language;
  }, [language, isRTL]);

  // Load school settings to get custom pupil label (LMS routes only)
  useEffect(() => {
    if (!fetchSettings) return;
    fetch("/api/settings", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (data.pupilLabel) setPupilLabelEn(data.pupilLabel);
        if (data.pupilLabelAr) setPupilLabelArState(data.pupilLabelAr);
      })
      .catch(() => {});
  }, [fetchSettings]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, isRTL, pupilLabel, setPupilLabel }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}
