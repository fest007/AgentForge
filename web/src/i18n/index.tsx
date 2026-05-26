"use client";

import { createContext, useContext, useState, useCallback, useMemo } from "react";
import zh from "./messages/zh.json";
import en from "./messages/en.json";

type Messages = typeof zh;
type Locale = "zh" | "en";

const messages: Record<Locale, Messages> = { zh, en };

interface I18nContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function getNestedValue(obj: Record<string, unknown>, path: string): string {
  const keys = path.split(".");
  let current: unknown = obj;
  for (const key of keys) {
    if (current === null || current === undefined || typeof current !== "object") return path;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === "string" ? current : path;
}

function getInitialLocale(): Locale {
  if (typeof window === "undefined") return "zh";
  const cookie = document.cookie.split("; ").find((c) => c.startsWith("locale="));
  const val = cookie?.split("=")[1];
  if (val === "en" || val === "zh") return val;
  return "zh";
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);

  const setLocale = useCallback((l: Locale) => {
    document.cookie = `locale=${l};path=/;max-age=31536000`;
    setLocaleState(l);
  }, []);

  const t = useCallback(
    (key: string) => getNestedValue(messages[locale] as unknown as Record<string, unknown>, key),
    [locale]
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslations(prefix?: string) {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useTranslations must be used within I18nProvider");

  const t = useCallback(
    (key: string) => ctx.t(prefix ? `${prefix}.${key}` : key),
    [ctx, prefix]
  );

  return t;
}

export function useLocale() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useLocale must be used within I18nProvider");
  return { locale: ctx.locale, setLocale: ctx.setLocale };
}
