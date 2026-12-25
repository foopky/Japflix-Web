"use client";

import React, { useEffect, useState } from "react";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n-client";
import { useResponsiveStyles } from "@/lib/responsive";

export const GUIDE_STORAGE_KEY = "vocab_guide_seen_v1";

/** Returns true when the user has never dismissed the guide before. */
export const shouldShowGuide = (): boolean => {
  try {
    return !window.localStorage.getItem(GUIDE_STORAGE_KEY);
  } catch {
    // private mode / storage disabled -> just don't nag the user
    return false;
  }
};

export const markGuideAsSeen = () => {
  try {
    window.localStorage.setItem(GUIDE_STORAGE_KEY, "1");
  } catch {
    // ignore
  }
};

interface GuideStep {
  icon: string;
  title: MessageKey;
  lines: MessageKey[];
}

const STEPS: GuideStep[] = [
  {
    icon: "👋",
    title: "guide1Title",
    lines: ["guide1A", "guide1B", "guide1C"],
  },
  {
    icon: "📁",
    title: "guide2Title",
    lines: ["guide2A", "guide2B", "guide2C"],
  },
  {
    icon: "➕",
    title: "guide3Title",
    lines: ["guide3A", "guide3B", "guide3C"],
  },
  {
    icon: "✍️",
    title: "guide4Title",
    lines: ["guide4A", "guide4B", "guide4C"],
  },
  {
    icon: "🎯",
    title: "guide5Title",
    lines: ["guide5A", "guide5B", "guide5C"],
  },
  {
    icon: "🌐",
    title: "guide6Title",
    lines: ["guide6A", "guide6B", "guide6C"],
  },
];



export default function OnboardingGuide({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [stepIndex, setStepIndex] = useState(0);
  const styles = useResponsiveStyles(baseStyles, mobileStyles);

  // always restart from the first slide when the guide is opened
  useEffect(() => {
    if (open) setStepIndex(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight")
        setStepIndex((i) => Math.min(i + 1, STEPS.length - 1));
      if (event.key === "ArrowLeft") setStepIndex((i) => Math.max(i - 1, 0));
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const step = STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === STEPS.length - 1;

  return (
    <div
      style={styles.overlay}
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t("howToUse")}
    >
      <div style={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <span style={styles.stepCount}>
            {stepIndex + 1} / {STEPS.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            style={styles.skipButton}
            aria-label={t("close")}
          >
            {t("guideSkip")}
          </button>
        </div>

        <div style={styles.body}>
          <div style={styles.icon}>{step.icon}</div>
          <h2 style={styles.title}>{t(step.title)}</h2>
          <ul style={styles.list}>
            {step.lines.map((line) => (
              <li key={line} style={styles.listItem}>
                {t(line)}
              </li>
            ))}
          </ul>
        </div>

        <div style={styles.dots}>
          {STEPS.map((s, i) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setStepIndex(i)}
              aria-label={t("guideStep", { step: i + 1 })}
              style={{
                ...styles.dot,
                ...(i === stepIndex ? styles.dotActive : {}),
              }}
            />
          ))}
        </div>

        <div style={styles.footer}>
          <button
            type="button"
            onClick={() => setStepIndex((i) => Math.max(i - 1, 0))}
            style={{
              ...styles.button,
              ...styles.secondaryButton,
              visibility: isFirst ? "hidden" : "visible",
            }}
          >
            {t("back")}
          </button>
          <button
            type="button"
            onClick={() =>
              isLast ? onClose() : setStepIndex((i) => i + 1)
            }
            style={{ ...styles.button, ...styles.primaryButton }}
          >
            {isLast ? t("guideStart") : t("nextStep")}
          </button>
        </div>
      </div>
    </div>
  );
}

const baseStyles: Record<string, React.CSSProperties> = {
  overlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    zIndex: 1200,
  },
  modal: {
    backgroundColor: "#fff",
    borderRadius: 18,
    width: 560,
    maxWidth: "100%",
    maxHeight: "90vh",
    overflowY: "auto",
    boxShadow: "0 24px 60px rgba(15, 23, 42, 0.35)",
    fontFamily: "'Noto Sans', 'Inter', system-ui, -apple-system, sans-serif",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px 0",
  },
  stepCount: {
    fontSize: 13,
    fontWeight: 700,
    color: "#94a3b8",
    letterSpacing: 0.5,
  },
  skipButton: {
    border: "none",
    background: "transparent",
    color: "#64748b",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    padding: 4,
  },
  body: {
    padding: "8px 28px 4px",
    textAlign: "center",
  },
  icon: {
    fontSize: 46,
    lineHeight: 1.2,
    marginBottom: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: 800,
    color: "#0f172a",
    margin: "0 0 16px",
  },
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: 10,
    textAlign: "start",
  },
  listItem: {
    fontSize: 14.5,
    lineHeight: 1.65,
    color: "#475569",
    backgroundColor: "#f8fafc",
    border: "1px solid #e2e8f0",
    borderRadius: 10,
    padding: "10px 14px",
  },
  dots: {
    display: "flex",
    justifyContent: "center",
    gap: 8,
    padding: "20px 0 4px",
  },
  dot: {
    width: 8,
    height: 8,
    padding: 0,
    borderRadius: "50%",
    border: "none",
    backgroundColor: "#cbd5e1",
    cursor: "pointer",
    transition: "all 0.2s ease",
  },
  dotActive: {
    width: 22,
    borderRadius: 999,
    backgroundColor: "#03a9fc",
  },
  footer: {
    display: "flex",
    justifyContent: "space-between",
    gap: 10,
    padding: "12px 20px 20px",
  },
  button: {
    padding: "11px 20px",
    borderRadius: 10,
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
    transition: "all 0.2s ease",
  },
  primaryButton: {
    backgroundColor: "#03a9fc",
    color: "#fff",
    border: "none",
    minWidth: 130,
  },
  secondaryButton: {
    backgroundColor: "#f1f5f9",
    color: "#0f172a",
    border: "1px solid #e2e8f0",
  },
};

const mobileStyles: Record<string, React.CSSProperties> = {
  overlay: { padding: 12, alignItems: "flex-start", overflowY: "auto" },
  // 90vh measures past the address bar on a phone, so the footer ends up
  // below the fold with no way to reach it
  modal: { maxHeight: "calc(100dvh - 24px)", marginTop: "auto", marginBottom: "auto" },
  body: { padding: "8px 16px 4px" },
  icon: { fontSize: 38 },
  title: { fontSize: 19, margin: "0 0 12px" },
  listItem: { fontSize: 13.5, padding: "9px 12px" },
  footer: { padding: "12px 16px 16px", gap: 8 },
  button: { flex: 1, padding: "12px 14px" },
  // the fixed width would push "Get started" off the edge next to Back
  primaryButton: { minWidth: 0 },
};
