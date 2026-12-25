"use client";

import { createContext, useContext, useMemo } from "react";
import {
  formatMessage,
  type Locale,
  type Messages,
  type Translate,
} from "./i18n";

const I18nContext = createContext<{ locale: Locale; t: Translate } | null>(
  null,
);

export function I18nProvider({
  locale,
  messages,
  children,
}: {
  locale: Locale;
  messages: Messages;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({
      locale,
      t: ((key, values) => formatMessage(messages[key], values)) as Translate,
    }),
    [locale, messages],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}
