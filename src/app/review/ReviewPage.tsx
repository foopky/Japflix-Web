"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAccessToken } from "@/lib/api";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n-client";
import {
  type ReviewSnapshot,
  readSnapshot,
  reviewNow,
  saveAnswer,
} from "@/lib/review-db";
import {
  type Answer,
  type ReviewCard,
  dueCards,
  groupByMinutes,
  pickCard,
  upcomingCards,
} from "@/lib/review-rules";
import {
  SendError,
  announceChange,
  changeFolder,
  loadSession,
  onOtherTabChange,
  sendRecords,
} from "@/lib/review-sync";
import FolderPicker from "./FolderPicker";
import ReviewSettingsPanel from "./ReviewSettingsPanel";
import StudyCard from "./StudyCard";
import { styles } from "./styles";

const EMPTY: ReviewSnapshot = { meta: null, cards: [], unsent: 0 };
// how often the "all done" screen checks for cards that have come back
const WAIT_TICK_MS = 5000;

const isSameCard = (a: ReviewCard, b: ReviewCard) =>
  a.wordId === b.wordId &&
  a.step === b.step &&
  a.nextReviewAt === b.nextReviewAt;

export default function ReviewPage({
  authToken,
  userId,
}: {
  authToken: string;
  userId: string;
}) {
  useAccessToken(authToken, userId);
  const { t, locale } = useI18n();

  const [snapshot, setSnapshot] = useState(EMPTY);
  const [current, setCurrent] = useState<ReviewCard | null>(null);
  // counts cards shown, so the same word coming back still starts face down
  const [turn, setTurn] = useState(0);
  // blocks answers while the cards are being replaced
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [, setTick] = useState(0);

  const loadingRef = useRef(false);
  const answeringRef = useRef(false);
  // cards the user chose to study before they were due
  const earlyRef = useRef(new Set<number>());
  // set when a send or load failed, so reconnecting knows to try again
  const retryRef = useRef<"send" | "load" | null>(null);

  const showNext = useCallback((next: ReviewCard | null) => {
    setCurrent(next);
    setTurn((value) => value + 1);
  }, []);

  /** Re-reads the stored state and moves on to the card that is up next. */
  const advance = useCallback(async () => {
    const stored = await readSnapshot(userId);
    const next = stored.meta
      ? pickCard(stored.cards, reviewNow(stored.meta), earlyRef.current)
      : null;
    setSnapshot(stored);
    showNext(next);
    return { stored, next };
  }, [userId, showNext]);

  /** Runs something that replaces the cards, with answering blocked. */
  const replaceCards = useCallback(
    async (work: () => Promise<void>, failure: MessageKey) => {
      if (loadingRef.current) return false;
      loadingRef.current = true;
      setIsLoading(true);
      setNotice(null);
      let succeeded = false;
      try {
        await work();
        earlyRef.current.clear();
        retryRef.current = null;
        succeeded = true;
      } catch (error) {
        console.error("Failed to load the study session:", error);
        retryRef.current = "load";
        setNotice(error instanceof SendError ? "sendFailed" : failure);
      }
      try {
        await advance();
      } catch (error) {
        console.error("Failed to read stored cards:", error);
      } finally {
        loadingRef.current = false;
        setIsLoading(false);
      }
      return succeeded;
    },
    [advance],
  );

  const load = useCallback(
    () => replaceCards(() => loadSession(userId), "loadFailed"),
    [replaceCards, userId],
  );

  const send = useCallback(async () => {
    setIsSending(true);
    try {
      await sendRecords(userId);
      retryRef.current = null;
      setNotice(null);
    } catch (error) {
      console.error("Failed to send study records:", error);
      retryRef.current = "send";
      setNotice("sendFailed");
    }
    try {
      // answers may have been added meanwhile, so count again
      const { unsent } = await readSnapshot(userId);
      setSnapshot((prev) => ({ ...prev, unsent }));
    } finally {
      setIsSending(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const handleOnline = () => {
      if (retryRef.current === "load") void load();
      else if (retryRef.current === "send") void send();
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [load, send]);

  // Another tab answered, sent or switched folders. Leave the card on screen
  // alone unless it is no longer the one stored.
  useEffect(
    () =>
      onOtherTabChange(userId, async () => {
        if (loadingRef.current || answeringRef.current) return;
        const stored = await readSnapshot(userId);
        setSnapshot(stored);
        if (current && !stored.cards.some((card) => isSameCard(card, current))) {
          showNext(
            stored.meta
              ? pickCard(stored.cards, reviewNow(stored.meta), earlyRef.current)
              : null,
          );
        }
      }),
    [userId, current, showNext],
  );

  // Nothing to show: keep the countdown fresh and carry on by itself once a
  // card is due.
  const { meta, cards, unsent } = snapshot;
  const isWaiting = !current && !isLoading && cards.length > 0;
  useEffect(() => {
    if (!isWaiting || !meta) return;
    const timer = setInterval(() => {
      const next = pickCard(cards, reviewNow(meta), earlyRef.current);
      if (next) showNext(next);
      else setTick((value) => value + 1);
    }, WAIT_TICK_MS);
    return () => clearInterval(timer);
  }, [isWaiting, meta, cards, showNext]);

  const handleAnswer = async (answer: Answer) => {
    if (!current || answeringRef.current || loadingRef.current) return;
    answeringRef.current = true;
    try {
      await saveAnswer(userId, current, answer);
      earlyRef.current.delete(current.wordId);
      const { stored, next } = await advance();
      announceChange(userId);
      if (next) return;
      // The only automatic send: once, when there is nothing left to show.
      // Loading sends first, so it covers the case where more is waiting.
      if (stored.meta?.extraDue) void load();
      else void send();
    } catch (error) {
      console.error("Failed to store the answer:", error);
      setNotice("saveFailed");
    } finally {
      answeringRef.current = false;
    }
  };

  const handlePickFolder = async (folderId: number) => {
    const changed = await replaceCards(
      () => changeFolder(userId, folderId),
      "folderChangeFailed",
    );
    if (changed) setShowSettings(false);
  };

  const now = meta ? reviewNow(meta) : 0;
  const upcoming = upcomingCards(cards, now);

  const handleStudyNow = () => {
    earlyRef.current = new Set(upcoming.map((card) => card.wordId));
    showNext(pickCard(cards, now, earlyRef.current));
  };

  const renderDone = () => {
    if (!meta) return null;
    if (meta.received === 0 && cards.length === 0) {
      return (
        <section style={styles.card}>
          <p style={styles.doneTitle}>
            {meta.newWordsStudiedToday >= meta.dailyNewWords
              ? t("newWordsDoneToday")
              : t("noWordsToStudy")}
          </p>
        </section>
      );
    }
    const relativeTime = new Intl.RelativeTimeFormat(locale);
    return (
      <section style={styles.card}>
        <p style={styles.doneTitle}>🎉 {t("studyDone")}</p>
        {upcoming.length > 0 && (
          <>
            <p style={styles.muted}>{t("comingBack")}</p>
            <ul style={styles.upcomingList}>
              {groupByMinutes(upcoming, now).map(({ minutes, count }) => (
                <li key={minutes}>
                  {relativeTime.format(minutes, "minute")} ·{" "}
                  {t("wordCount", { count })}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={handleStudyNow}
              style={{ ...styles.button, ...styles.primary, ...styles.wide }}
            >
              {t("studyNow")}
            </button>
          </>
        )}
      </section>
    );
  };

  const renderBody = () => {
    if (isLoading) return <p style={styles.center}>{t("loading")}</p>;
    if (!meta) return <p style={styles.center}>{t("loadFailedEmpty")}</p>;
    if (!meta.folder) {
      return (
        <section style={styles.panel}>
          <h2 style={styles.panelTitle}>{t("chooseStudyFolder")}</h2>
          <p style={styles.muted}>{t("chooseStudyFolderHint")}</p>
          <FolderPicker
            userId={userId}
            currentId={null}
            disabled={isLoading}
            onPick={handlePickFolder}
          />
        </section>
      );
    }
    if (!current) return renderDone();
    return (
      <StudyCard
        key={turn}
        card={current}
        rules={meta.rules}
        disabled={isLoading}
        onAnswer={handleAnswer}
      />
    );
  };

  const reviewsLeft =
    dueCards(cards, now).length +
    (meta?.extraDue ?? 0) +
    upcoming.filter((card) => earlyRef.current.has(card.wordId)).length;
  const newWordsLeft = cards.filter((card) => card.step === null).length;

  return (
    <div style={styles.container}>
      <div style={styles.content}>
        <div style={styles.header}>
          <h1 style={styles.title}>{t("review")}</h1>
          {meta?.folder && (
            <button
              type="button"
              aria-expanded={showSettings}
              onClick={() => setShowSettings((shown) => !shown)}
              style={styles.button}
            >
              ⚙ {t("reviewSettings")}
            </button>
          )}
        </div>

        {meta?.folder && (
          <div style={styles.status}>
            <strong dir="auto">📁 {meta.folder.name}</strong>
            <span>{t("reviewsLeft", { count: reviewsLeft })}</span>
            <span>{t("newWordsLeft", { count: newWordsLeft })}</span>
          </div>
        )}
        <div style={styles.row}>
          <button
            type="button"
            disabled={isSending || isLoading || unsent === 0}
            onClick={send}
            style={{ ...styles.button, opacity: unsent === 0 ? 0.6 : 1 }}
          >
            {isSending ? t("sending") : t("sendRecords")}
            {unsent > 0 && ` · ${t("unsentCount", { count: unsent })}`}
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={load}
            style={styles.button}
          >
            {t("loadWords")}
          </button>
        </div>
        {/* with no cards stored, the body already explains the failed load */}
        {notice && !(notice === "loadFailed" && !meta) && (
          <p role="alert" style={styles.notice}>
            {t(notice)}
          </p>
        )}

        {showSettings && meta?.folder && (
          <ReviewSettingsPanel
            userId={userId}
            folderId={meta.folder.id}
            disabled={isLoading}
            onPickFolder={handlePickFolder}
          />
        )}
        {renderBody()}
      </div>
    </div>
  );
}
