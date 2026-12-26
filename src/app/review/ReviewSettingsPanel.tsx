"use client";

import { type FormEvent, useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n-client";
import { fetchReviewSettings, updateReviewSettings } from "@/lib/review-sync";
import FolderPicker from "./FolderPicker";
import { styles } from "./styles";

const MAX_DAILY_NEW_WORDS = 100;

export default function ReviewSettingsPanel({
  userId,
  folderId,
  disabled,
  onPickFolder,
}: {
  userId: string;
  folderId: number;
  disabled: boolean;
  onPickFolder: (folderId: number) => void;
}) {
  const { t } = useI18n();
  // null until the saved value arrives, so a guess can't be saved over it
  const [daily, setDaily] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);

  useEffect(() => {
    let ignore = false;
    fetchReviewSettings()
      .then((settings) => !ignore && setDaily(String(settings.dailyNewWords)))
      .catch((error) => {
        console.error("Failed to fetch review settings:", error);
        if (!ignore) setMessage({ text: t("loadFailedEmpty"), isError: true });
      });
    return () => {
      ignore = true;
    };
  }, [t]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (daily === null) return;
    const value = Number(daily);
    if (
      daily.trim() === "" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > MAX_DAILY_NEW_WORDS
    ) {
      setMessage({ text: t("dailyNewWordsInvalid"), isError: true });
      return;
    }
    setIsSaving(true);
    setMessage(null);
    try {
      const saved = await updateReviewSettings({ dailyNewWords: value });
      setDaily(String(saved.dailyNewWords));
      setMessage({ text: t("saved"), isError: false });
    } catch (error) {
      console.error("Failed to save review settings:", error);
      setMessage({ text: t("saveFailed"), isError: true });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section style={styles.panel} aria-label={t("reviewSettings")}>
      <h2 style={styles.panelTitle}>{t("reviewSettings")}</h2>
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="daily-new-words" style={styles.label}>
          {t("dailyNewWords")}
        </label>
        <div style={styles.row}>
          <input
            id="daily-new-words"
            type="number"
            min={0}
            max={MAX_DAILY_NEW_WORDS}
            step={1}
            value={daily ?? ""}
            onChange={(e) => setDaily(e.target.value)}
            disabled={daily === null || isSaving}
            style={styles.input}
          />
          <button
            type="submit"
            disabled={daily === null || isSaving}
            style={styles.button}
          >
            {isSaving ? t("saving") : t("save")}
          </button>
        </div>
        {message && (
          <p role="status" style={message.isError ? styles.error : styles.muted}>
            {message.text}
          </p>
        )}
        <p style={styles.muted}>{t("dailyNewWordsHint")}</p>
      </form>
      <h3 style={styles.label}>{t("studyFolder")}</h3>
      <FolderPicker
        userId={userId}
        currentId={folderId}
        disabled={disabled}
        onPick={onPickFolder}
      />
    </section>
  );
}
