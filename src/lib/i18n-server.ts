import "server-only";
import { cookies, headers } from "next/headers";
import {
  LOCALE_COOKIE,
  isLocale,
  negotiateLocale,
  type Locale,
  type Messages,
} from "./i18n";

// Imported on demand and only on the server, so the browser receives the one
// language it needs. The type makes a missing key a build error.
const LOADERS: Record<Locale, () => Promise<{ default: Messages }>> = {
  en: () => import("@/messages/en.json"),
  "zh-Hans": () => import("@/messages/zh-Hans.json"),
  "zh-Hant": () => import("@/messages/zh-Hant.json"),
  ko: () => import("@/messages/ko.json"),
  "es-ES": () => import("@/messages/es-ES.json"),
  "es-419": () => import("@/messages/es-419.json"),
  "pt-BR": () => import("@/messages/pt-BR.json"),
  "pt-PT": () => import("@/messages/pt-PT.json"),
  fr: () => import("@/messages/fr.json"),
  de: () => import("@/messages/de.json"),
  it: () => import("@/messages/it.json"),
  ru: () => import("@/messages/ru.json"),
  ar: () => import("@/messages/ar.json"),
  th: () => import("@/messages/th.json"),
  vi: () => import("@/messages/vi.json"),
  id: () => import("@/messages/id.json"),
  ms: () => import("@/messages/ms.json"),
  tr: () => import("@/messages/tr.json"),
  pl: () => import("@/messages/pl.json"),
  nl: () => import("@/messages/nl.json"),
  sv: () => import("@/messages/sv.json"),
  ro: () => import("@/messages/ro.json"),
  hi: () => import("@/messages/hi.json"),
};

/** The language picked earlier, otherwise the browser's preference. */
export async function getLocale(): Promise<Locale> {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(saved)) return saved;
  return negotiateLocale((await headers()).get("accept-language"));
}

export async function getMessages(locale: Locale): Promise<Messages> {
  return (await LOADERS[locale]()).default;
}
