// app/layout.tsx
import type { Viewport } from "next";
import AppNav from "./component/AppNav";
import Footer from "./component/footer";
import { I18nProvider } from "@/lib/i18n-client";
import { getLocale, getMessages } from "@/lib/i18n-server";
import { localeDirection } from "@/lib/i18n";
import "./globals.css";

export const metadata = {
  title: "Japflix Voca",
};

// without this a phone lays the page out at ~980px wide and scales it down
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await getLocale();
  const messages = await getMessages(locale);

  return (
    <html lang={locale} dir={localeDirection(locale)}>
      {/* the flex column that keeps the footer down is in globals.css */}
      <body>
        <I18nProvider locale={locale} messages={messages}>
          <AppNav />
          {/* min-width lets a wide child shrink instead of stretching the page */}
          <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
          <Footer />
        </I18nProvider>
      </body>
    </html>
  );
}
