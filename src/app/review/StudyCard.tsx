"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n-client";
import { type Answer, type ReviewCard, nextStep } from "@/lib/review-rules";
import { sceneLabel, sceneUrl, splitAtSurface } from "@/lib/subtitle";
import type { ReviewRules } from "../../../types/contents";
import { styles } from "./styles";

const RATINGS = ["easy", "normal", "hard"] as const;

/** "30 minutes", "1 day" and so on, in the display language. */
function formatInterval(seconds: number, locale: string): string {
  const [value, unit] =
    seconds >= 86400
      ? [seconds / 86400, "day"]
      : seconds >= 3600
        ? [seconds / 3600, "hour"]
        : [seconds / 60, "minute"];
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "long",
    maximumFractionDigits: 1,
  }).format(value);
}

/**
 * One flashcard. Give it a new `key` per card shown, so the next one starts
 * face down.
 */
export default function StudyCard({
  card,
  rules,
  disabled,
  onAnswer,
}: {
  card: ReviewCard;
  rules: ReviewRules;
  disabled: boolean;
  onAnswer: (answer: Answer) => void;
}) {
  const { t, locale } = useI18n();
  const [revealed, setRevealed] = useState(false);
  const { word, step, sentences } = card;

  // A blank only makes sense for a word that has been studied. Going by the
  // step rotates through the lines from one review to the next.
  const blanks = sentences.flatMap(
    (sentence) => splitAtSurface(sentence.subtitle, sentence.surface) ?? [],
  );
  const blank =
    step === null || blanks.length === 0 ? null : blanks[step % blanks.length];

  const readings = (["kundoku", "ondoku", "pronunciation"] as const).filter(
    (field) => word[field],
  );

  return (
    <article style={styles.card} data-testid="study-card">
      <div style={styles.muted}>
        {step === null ? t("newWordTag") : blank ? t("fillBlank") : t("word")}
      </div>
      {blank ? (
        <p dir="auto" style={styles.blankLine}>
          {blank.before}
          <span style={styles.blank}>
            {revealed ? blank.surface : "\u3000\u3000\u3000"}
          </span>
          {blank.after}
        </p>
      ) : (
        <p dir="auto" style={styles.word}>
          {word.word}
        </p>
      )}

      {revealed && (
        <div style={styles.back}>
          {blank && (
            <p dir="auto" style={styles.answerWord}>
              {word.word}
            </p>
          )}
          <p dir="auto" style={styles.meaning}>
            {word.meaning}
          </p>
          {readings.map((field) => (
            <p key={field} style={styles.reading}>
              <span style={styles.muted}>{t(field)}</span>{" "}
              <span dir="auto">{word[field]}</span>
            </p>
          ))}
          {sentences.map((sentence) => {
            const url = sceneUrl(sentence);
            return (
              <div key={sentence.id} style={styles.sentence}>
                <p dir="auto" style={styles.sentenceText}>
                  {sentence.subtitle}
                </p>
                {sentence.translation && (
                  <p dir="auto" style={styles.sentenceTranslation}>
                    {sentence.translation}
                  </p>
                )}
                <div style={styles.row}>
                  <span style={styles.muted}>{sceneLabel(sentence)}</span>
                  {url && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={styles.link}
                    >
                      ▶ {t("openScene")}
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!revealed && (
        <button
          type="button"
          onClick={() => setRevealed(true)}
          style={{ ...styles.button, ...styles.wide }}
        >
          {t("showAnswer")}
        </button>
      )}
      {step === null ? (
        <div style={styles.answers}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAnswer({ learned: true })}
            style={styles.answer}
          >
            {t("alreadyKnow")}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAnswer({ step: 0 })}
            style={{ ...styles.answer, ...styles.primary }}
          >
            {t("startLearning")}
          </button>
        </div>
      ) : (
        revealed && (
          <div style={styles.answers}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onAnswer({ learned: true })}
              style={styles.answer}
            >
              {t("alreadyKnow")}
            </button>
            {RATINGS.map((rating) => {
              const target = nextStep(step, rules[rating], rules);
              return (
                <button
                  key={rating}
                  type="button"
                  disabled={disabled}
                  onClick={() => onAnswer({ step: target })}
                  style={{ ...styles.answer, ...styles.primary }}
                >
                  {t(rating)} ·{" "}
                  {formatInterval(rules.intervalsSeconds[target], locale)}
                </button>
              );
            })}
          </div>
        )
      )}
    </article>
  );
}
