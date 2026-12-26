"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n-client";
import OriginalSentenceCard from "./OriginalSentenceCard";
import type { OriginalSentence, Page } from "../../../types/contents";

const PREVIEW_SIZE = 5;

/** The subtitle lines a word was saved from, for the word's own screen. */
export default function WordLines({ wordId }: { wordId: string }) {
  const { t } = useI18n();
  const [result, setResult] = useState<Page<OriginalSentence> | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setFailed(false);
    api
      .get<Page<OriginalSentence>>("/original-sentences", {
        params: { wordId, page: 0, size: PREVIEW_SIZE },
        signal: controller.signal,
      })
      .then(({ data }) => setResult(data))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Failed to fetch subtitle lines:", error);
        setFailed(true);
      });
    return () => controller.abort();
  }, [wordId]);

  const toggle = (id: number) =>
    setShown((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <section style={{ marginBottom: 28 }}>
      <h2 style={{ fontSize: 22, color: "#374151", margin: "0 0 12px" }}>
        {t("linesWithWord")}
      </h2>
      {failed && <p style={{ color: "#b91c1c" }}>{t("fetchSentencesFailed")}</p>}
      {!failed && !result && <p>{t("loading")}</p>}
      {result?.content.length === 0 && (
        <p style={{ color: "#64748b" }}>{t("noLines")}</p>
      )}
      {result?.content.map((sentence) => (
        <OriginalSentenceCard
          key={sentence.id}
          sentence={sentence}
          translationVisible={shown.has(sentence.id)}
          onToggleTranslation={() => toggle(sentence.id)}
        />
      ))}
      {result && result.totalPages > 1 && (
        <Link
          href={`/others/original-sentences?wordId=${encodeURIComponent(wordId)}`}
          style={{ color: "#0369a1", fontWeight: 600 }}
        >
          {t("viewAll")} ({result.totalElements})
        </Link>
      )}
    </section>
  );
}
