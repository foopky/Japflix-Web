import type en from "@/messages/en.json";

// Shared by the server layout and the client provider, so this file must stay
// free of both `next/headers` and React.

/** English is the source of truth: every other file must have the same keys. */
export type Messages = Record<keyof typeof en, string>;
export type MessageKey = keyof Messages;
export type Translate = (
  key: MessageKey,
  values?: Record<string, string | number>,
) => string;

/**
 * Display languages, matching the ones the Japflix extension supports. Names
 * are written in the language itself so people can find theirs whatever the
 * page is currently showing.
 */
export const LOCALES = [
  { code: "en", name: "English" },
  { code: "zh-Hans", name: "简体中文" },
  { code: "zh-Hant", name: "繁體中文" },
  { code: "ko", name: "한국어" },
  { code: "es-ES", name: "Español (España)" },
  { code: "es-419", name: "Español (Latinoamérica)" },
  { code: "pt-BR", name: "Português (Brasil)" },
  { code: "pt-PT", name: "Português (Portugal)" },
  { code: "fr", name: "Français" },
  { code: "de", name: "Deutsch" },
  { code: "it", name: "Italiano" },
  { code: "ru", name: "Русский" },
  { code: "ar", name: "العربية" },
  { code: "th", name: "ไทย" },
  { code: "vi", name: "Tiếng Việt" },
  { code: "id", name: "Bahasa Indonesia" },
  { code: "ms", name: "Bahasa Melayu" },
  { code: "tr", name: "Türkçe" },
  { code: "pl", name: "Polski" },
  { code: "nl", name: "Nederlands" },
  { code: "sv", name: "Svenska" },
  { code: "ro", name: "Română" },
  { code: "hi", name: "हिन्दी" },
] as const;

export type Locale = (typeof LOCALES)[number]["code"];

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "locale";

export function isLocale(value: string | null | undefined): value is Locale {
  return LOCALES.some((locale) => locale.code === value);
}

export function localeDirection(locale: Locale): "ltr" | "rtl" {
  return locale === "ar" ? "rtl" : "ltr";
}

/** Maps one browser language tag ("zh-TW", "es-MX") to a locale we have. */
function matchLocale(tag: string): Locale | null {
  const [language, ...subtags] = tag.toLowerCase().split("-");
  const has = (...values: string[]) => values.some((v) => subtags.includes(v));

  switch (language) {
    case "zh":
      if (has("hant")) return "zh-Hant";
      if (has("hans")) return "zh-Hans";
      return has("tw", "hk", "mo") ? "zh-Hant" : "zh-Hans";
    case "es":
      return has("es") ? "es-ES" : "es-419";
    case "pt":
      // outside Brazil, Portuguese follows the European norm
      return subtags.length === 0 || has("br") ? "pt-BR" : "pt-PT";
    default:
      return isLocale(language) ? language : null;
  }
}

/** Best supported locale for an Accept-Language header. */
export function negotiateLocale(header: string | null | undefined): Locale {
  const tags = (header ?? "")
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.find((p) => p.trim().startsWith("q="));
      return { tag, q: q ? Number(q.trim().slice(2)) || 0 : 1 };
    })
    .filter(({ tag, q }) => tag && q > 0)
    .sort((a, b) => b.q - a.q);

  for (const { tag } of tags) {
    const locale = matchLocale(tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

/** Replaces `{name}` placeholders; an unknown one is left visible. */
export function formatMessage(
  message: string,
  values: Record<string, string | number> = {},
): string {
  return message.replace(/\{(\w+)\}/g, (placeholder, name) =>
    name in values ? String(values[name]) : placeholder,
  );
}
