"use client";

import { useLocale } from "@/i18n";

const locales = [
  { code: "zh" as const, label: "中文" },
  { code: "en" as const, label: "EN" },
];

export function LocaleSwitcher() {
  const { locale, setLocale } = useLocale();

  return (
    <div className="flex items-center gap-1 text-xs">
      {locales.map((l) => (
        <button
          key={l.code}
          onClick={() => setLocale(l.code)}
          className={`px-2 py-1 rounded transition-colors ${
            locale === l.code
              ? "bg-zinc-200 text-zinc-900 font-medium"
              : "text-zinc-500 hover:text-zinc-700 hover:bg-zinc-100"
          }`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
