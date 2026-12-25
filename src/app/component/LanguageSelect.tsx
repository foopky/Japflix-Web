"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LOCALES, LOCALE_COOKIE } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n-client";

const ONE_YEAR = 60 * 60 * 24 * 365;

export default function LanguageSelect({
  style,
}: {
  style?: React.CSSProperties;
}) {
  const router = useRouter();
  const { locale, t } = useI18n();
  const [isPending, startTransition] = useTransition();

  const handleChange = (code: string) => {
    document.cookie = `${LOCALE_COOKIE}=${code}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
    // re-renders the server layout with the new messages while keeping
    // whatever the user has open or half typed
    startTransition(() => router.refresh());
  };

  return (
    <select
      aria-label={t("displayLanguage")}
      value={locale}
      onChange={(e) => handleChange(e.target.value)}
      disabled={isPending}
      style={{ ...baseStyle, ...style }}
    >
      {LOCALES.map(({ code, name }) => (
        <option key={code} value={code} lang={code}>
          {name}
        </option>
      ))}
    </select>
  );
}

const baseStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid #d1d5db",
  backgroundColor: "#fff",
  color: "#1f2937",
  fontSize: 14,
  cursor: "pointer",
};
