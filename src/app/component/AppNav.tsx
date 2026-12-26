"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  GraduationCap,
  MessageSquareText,
  Settings,
  type LucideIcon,
} from "lucide-react";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n-client";
import OnboardingGuide, { markGuideAsSeen } from "./OnboardingGuide";
import styles from "./AppNav.module.css";

interface Tab {
  label: MessageKey;
  icon: LucideIcon;
  /** The first page is the one the tab itself opens. */
  pages: { label: MessageKey; href: string }[];
  /** Pages that belong to the tab but are only reached from a word. */
  otherPaths?: string[];
}

const TABS: Tab[] = [
  {
    label: "tabWordbook",
    icon: BookOpen,
    pages: [
      { label: "tabWordbook", href: "/" },
      { label: "sharedFolders", href: "/others/shared-folder" },
    ],
  },
  {
    label: "tabStudy",
    icon: GraduationCap,
    pages: [
      { label: "review", href: "/review" },
      { label: "test", href: "/others/quiz" },
    ],
  },
  {
    label: "tabSentences",
    icon: MessageSquareText,
    pages: [
      { label: "originalSentences", href: "/others/original-sentences" },
      { label: "sentenceLists", href: "/others/view-sentences" },
    ],
    otherPaths: ["/others/create-sentences"],
  },
  {
    label: "settings",
    icon: Settings,
    pages: [{ label: "settings", href: "/others/settings" }],
  },
];

/**
 * The main tabs and, below them, the pages of the current tab. Shown only on
 * the signed-in screens; login, terms and the like match no tab.
 *
 * Links don't prefetch: every prefetch goes through the middleware, and several
 * at once with an expired token would each try to spend the same refresh token.
 */
export default function AppNav() {
  const pathname = usePathname();
  const { t } = useI18n();
  const [showGuide, setShowGuide] = useState(false);

  const currentTab = TABS.find(
    (tab) =>
      tab.pages.some((page) => page.href === pathname) ||
      tab.otherPaths?.includes(pathname),
  );
  if (!currentTab) return null;

  const closeGuide = () => {
    markGuideAsSeen();
    setShowGuide(false);
  };

  return (
    <>
      <nav className={styles.main} aria-label={t("mainMenu")}>
        <div className={styles.mainInner}>
          <Link href="/" prefetch={false} className={styles.brand}>
            Japflix Voca
          </Link>
          {TABS.map((tab) => (
            <Link
              key={tab.label}
              href={tab.pages[0].href}
              prefetch={false}
              aria-current={tab === currentTab ? "true" : undefined}
              className={styles.tab}
            >
              <tab.icon size={20} aria-hidden className={styles.icon} />
              <span className={styles.tabLabel}>{t(tab.label)}</span>
            </Link>
          ))}
        </div>
      </nav>
      <nav className={styles.sub} aria-label={t(currentTab.label)}>
        <div className={styles.subInner}>
          {currentTab.pages.map((page) => (
            <Link
              key={page.href}
              href={page.href}
              prefetch={false}
              aria-current={page.href === pathname ? "page" : undefined}
              className={styles.subLink}
            >
              {t(page.label)}
            </Link>
          ))}
          {currentTab.label === "settings" && (
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className={styles.subLink}
            >
              {t("howToUse")}
            </button>
          )}
        </div>
      </nav>
      <OnboardingGuide open={showGuide} onClose={closeGuide} />
    </>
  );
}
