import type { ReviewRules, Scene, SessionCard, SubtitleWord } from "../../types/contents";

// The spaced-repetition rules, as pure functions. The numbers themselves always
// come from the server's `rules`, so they can change without a web release.

/** The backend also sends words that come back within this window. */
export const UPCOMING_WINDOW_MS = 60 * 60 * 1000;

export interface ReviewCard {
  wordId: number;
  word: SubtitleWord;
  sentences: Scene[];
  /** null for a word that has not been started yet */
  step: number | null;
  /** epoch ms on the server's clock */
  nextReviewAt: number | null;
  order: number;
}

/** The latest unsent answer for a word, in the shape POST /reviews/sync takes. */
export type PendingResult = { wordId: number; reviewedAt: string } & (
  | { step: number; learned?: undefined }
  | { learned: true; step?: undefined }
);

export type Answer = { step: number } | { learned: true };

export const nextStep = (step: number, delta: number, rules: ReviewRules) =>
  Math.min(rules.intervalsSeconds.length - 1, Math.max(0, step + delta));

export const nextReviewAt = (
  step: number,
  reviewedAtMs: number,
  rules: ReviewRules,
) => reviewedAtMs + rules.intervalsSeconds[step] * 1000;

const isDue = (card: ReviewCard, now: number) =>
  card.nextReviewAt !== null && card.nextReviewAt <= now;

const byReviewTime = (a: ReviewCard, b: ReviewCard) =>
  (a.nextReviewAt ?? 0) - (b.nextReviewAt ?? 0) || a.order - b.order;

export const dueCards = (cards: ReviewCard[], now: number) =>
  cards.filter((card) => isDue(card, now)).sort(byReviewTime);

/** Started cards that are not due yet but will be within the hour. */
export const upcomingCards = (cards: ReviewCard[], now: number) =>
  cards
    .filter(
      (card) =>
        card.nextReviewAt !== null &&
        card.nextReviewAt > now &&
        card.nextReviewAt <= now + UPCOMING_WINDOW_MS,
    )
    .sort(byReviewTime);

/**
 * The card to show next: overdue reviews, then new words, then any the user
 * asked to study without waiting.
 */
export function pickCard(
  cards: ReviewCard[],
  now: number,
  early: ReadonlySet<number> = new Set(),
): ReviewCard | null {
  return (
    dueCards(cards, now)[0] ??
    cards
      .filter((card) => card.step === null)
      .sort((a, b) => a.order - b.order)[0] ??
    cards.filter((card) => early.has(card.wordId)).sort(byReviewTime)[0] ??
    null
  );
}

/** Groups waiting cards by whole minutes left, soonest first. */
export function groupByMinutes(
  cards: ReviewCard[],
  now: number,
): { minutes: number; count: number }[] {
  const groups = new Map<number, number>();
  for (const card of cards) {
    const minutes = Math.max(
      1,
      Math.ceil(((card.nextReviewAt ?? now) - now) / 60000),
    );
    groups.set(minutes, (groups.get(minutes) ?? 0) + 1);
  }
  return [...groups]
    .map(([minutes, count]) => ({ minutes, count }))
    .sort((a, b) => a.minutes - b.minutes);
}

/** The card after an answer, or null when it leaves the study set. */
export function answerCard(
  card: ReviewCard,
  answer: Answer,
  reviewedAtMs: number,
  rules: ReviewRules,
): ReviewCard | null {
  if ("learned" in answer) return null;
  return {
    ...card,
    step: answer.step,
    nextReviewAt: nextReviewAt(answer.step, reviewedAtMs, rules),
  };
}

/**
 * Turns a session response into cards. An answer given in another tab while
 * the response was on its way is newer than the response, so it goes on top.
 */
export function buildCards(
  session: { reviews: SessionCard[]; newWords: SessionCard[] },
  pending: PendingResult[],
  rules: ReviewRules,
): ReviewCard[] {
  const pendingByWord = new Map(pending.map((item) => [item.wordId, item]));
  return [...session.reviews, ...session.newWords].flatMap((item, order) => {
    const card: ReviewCard = {
      wordId: item.word.id,
      word: item.word,
      sentences: item.sentences ?? [],
      step: item.step,
      nextReviewAt: item.nextReviewAt ? Date.parse(item.nextReviewAt) : null,
      order,
    };
    const answer = pendingByWord.get(card.wordId);
    if (!answer) return [card];
    const answered = answerCard(
      card,
      answer.learned ? { learned: true } : { step: answer.step },
      Date.parse(answer.reviewedAt),
      rules,
    );
    return answered ? [answered] : [];
  });
}
