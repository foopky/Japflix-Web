"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n-client";
import { highlightWords, sceneLabel, sceneUrl } from "@/lib/subtitle";
import type { OriginalSentence } from "../../../types/contents";

/** One saved subtitle line, its translation covered until asked for. */
export default function OriginalSentenceCard({
  sentence,
  translationVisible,
  onToggleTranslation,
  onDelete,
}: {
  sentence: OriginalSentence;
  translationVisible: boolean;
  onToggleTranslation: () => void;
  onDelete?: () => void;
}) {
  const { t } = useI18n();
  const [openWord, setOpenWord] = useState<number | null>(null);

  const words = sentence.words ?? [];
  const segments = highlightWords(sentence.subtitle, words);
  // a word whose surface is unknown can't be marked in the line, so list it below
  const unmarked = words
    .map((_, index) => index)
    .filter((index) => !segments.some((s) => s.wordIndex === index));
  const url = sceneUrl(sentence);
  const word = openWord === null ? undefined : words[openWord]?.word;
  const readings = word
    ? [word.kundoku, word.ondoku, word.pronunciation].filter(Boolean)
    : [];

  const toggleWord = (index: number) =>
    setOpenWord((current) => (current === index ? null : index));

  return (
    <article style={styles.card}>
      <div style={styles.source}>{sceneLabel(sentence)}</div>
      <p dir="auto" style={styles.line}>
        {segments.map(({ text, wordIndex }, index) =>
          wordIndex === null ? (
            <span key={index}>{text}</span>
          ) : (
            <button
              key={index}
              type="button"
              aria-expanded={openWord === wordIndex}
              onClick={() => toggleWord(wordIndex)}
              style={styles.mark}
            >
              {text}
            </button>
          ),
        )}
      </p>
      {unmarked.length > 0 && (
        <div style={styles.row}>
          {unmarked.map((index) => (
            <button
              key={index}
              type="button"
              aria-expanded={openWord === index}
              onClick={() => toggleWord(index)}
              style={styles.chip}
            >
              {words[index].word.word}
            </button>
          ))}
        </div>
      )}
      {word && (
        <div dir="auto" style={styles.meaning}>
          <strong>{word.word}</strong>
          {readings.length > 0 && ` (${readings.join(" · ")})`} — {word.meaning}
        </div>
      )}
      {sentence.translation && translationVisible && (
        <p dir="auto" style={styles.translation}>
          {sentence.translation}
        </p>
      )}
      <div style={styles.row}>
        {sentence.translation && (
          <button
            type="button"
            onClick={onToggleTranslation}
            aria-expanded={translationVisible}
            style={styles.button}
          >
            {translationVisible ? t("hide") : t("showTranslation")}
          </button>
        )}
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            style={styles.button}
          >
            ▶ {t("openScene")}
          </a>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            style={{ ...styles.button, ...styles.delete }}
          >
            {t("delete")}
          </button>
        )}
      </div>
    </article>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: 12,
    padding: "clamp(14px, 4vw, 20px)",
    marginBottom: 14,
    boxShadow: "0 4px 12px rgba(15, 23, 42, 0.06)",
  },
  source: { fontSize: 13, color: "#64748b" },
  line: {
    fontSize: 18,
    fontWeight: 600,
    color: "#0f172a",
    lineHeight: 1.8,
    margin: "6px 0 10px",
  },
  mark: {
    font: "inherit",
    color: "#0369a1",
    background: "#e0f2fe",
    border: "none",
    borderBottom: "2px solid #38bdf8",
    borderRadius: 4,
    padding: "0 2px",
    cursor: "pointer",
  },
  chip: {
    fontSize: 14,
    color: "#0369a1",
    background: "#e0f2fe",
    border: "none",
    borderRadius: 14,
    padding: "4px 12px",
    marginBottom: 10,
    cursor: "pointer",
  },
  meaning: {
    fontSize: 14,
    color: "#334155",
    background: "#f8fafc",
    borderRadius: 8,
    padding: "10px 12px",
    marginBottom: 10,
    overflowWrap: "anywhere",
  },
  translation: { fontSize: 15, color: "#475569", margin: "0 0 12px" },
  row: { display: "flex", flexWrap: "wrap", gap: 8 },
  button: {
    fontSize: 14,
    fontWeight: 600,
    color: "#0f172a",
    background: "#f8fafc",
    border: "1px solid #d8dee9",
    borderRadius: 8,
    padding: "8px 12px",
    textDecoration: "none",
    cursor: "pointer",
  },
  delete: { color: "#b91c1c", marginInlineStart: "auto" },
};
