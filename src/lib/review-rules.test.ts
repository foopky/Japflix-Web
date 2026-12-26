import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answerCard,
  buildCards,
  groupByMinutes,
  nextReviewAt,
  nextStep,
  pickCard,
  upcomingCards,
  type ReviewCard,
} from "./review-rules.ts";
import type { SessionCard, SubtitleWord } from "../../types/contents.ts";

const rules = {
  intervalsSeconds: [
    300, 600, 1800, 3600, 43200, 86400, 259200, 604800, 1209600, 2592000,
  ],
  easy: 2,
  normal: 1,
  hard: -2,
};
const last = rules.intervalsSeconds.length - 1;
const NOW = Date.parse("2026-12-26T01:00:00Z");
const MINUTE = 60_000;

const word = (id: number) => ({ id, word: `w${id}` }) as SubtitleWord;
const card = (
  wordId: number,
  step: number | null,
  minutesFromNow: number | null,
): ReviewCard => ({
  wordId,
  word: word(wordId),
  sentences: [],
  step,
  nextReviewAt: minutesFromNow === null ? null : NOW + minutesFromNow * MINUTE,
  order: wordId,
});

test("steps are clamped to the ends of the interval table", () => {
  assert.equal(nextStep(0, rules.hard, rules), 0);
  assert.equal(nextStep(last, rules.easy, rules), last);
  assert.equal(nextStep(1, rules.easy, rules), 3);
  assert.equal(nextStep(1, rules.normal, rules), 2);
  assert.equal(nextStep(5, rules.hard, rules), 3);
});

test("the next review follows the interval of the new step", () => {
  assert.equal(nextReviewAt(0, NOW, rules), NOW + 5 * MINUTE);
  assert.equal(nextReviewAt(last, NOW, rules), NOW + 30 * 24 * 60 * MINUTE);
});

test("overdue reviews come first, oldest first, then new words", () => {
  const cards = [card(1, null, null), card(2, 1, -5), card(3, 1, -10)];
  assert.equal(pickCard(cards, NOW)?.wordId, 3);
  assert.equal(pickCard(cards.slice(0, 2), NOW)?.wordId, 2);
  assert.equal(pickCard(cards.slice(0, 1), NOW)?.wordId, 1);
});

test("a card that is not due only shows up when asked for", () => {
  const cards = [card(1, 0, 5)];
  assert.equal(pickCard(cards, NOW), null);
  assert.equal(pickCard(cards, NOW, new Set([1]))?.wordId, 1);
  assert.equal(pickCard(cards, NOW + 5 * MINUTE)?.wordId, 1);
});

test("upcoming cards are limited to the next hour and grouped by minute", () => {
  const cards = [card(1, 0, 5), card(2, 0, 4.5), card(3, 2, 30), card(4, 4, 61)];
  const upcoming = upcomingCards(cards, NOW);
  assert.deepEqual(upcoming.map((c) => c.wordId), [2, 1, 3]);
  assert.deepEqual(groupByMinutes(upcoming, NOW), [
    { minutes: 5, count: 2 },
    { minutes: 30, count: 1 },
  ]);
});

test("a known word leaves the study set", () => {
  assert.equal(answerCard(card(1, 3, -1), { learned: true }, NOW, rules), null);
});

test("answers still waiting to be sent win over the loaded session", () => {
  const item = (id: number): SessionCard => ({
    word: word(id),
    step: 1,
    nextReviewAt: "2026-12-26T00:30:00Z",
    sentences: [],
  });
  const cards = buildCards(
    { reviews: [item(1), item(2), item(3)], newWords: [] },
    [
      { wordId: 1, step: 2, reviewedAt: "2026-12-26T01:00:00.000Z" },
      { wordId: 2, learned: true, reviewedAt: "2026-12-26T01:00:00.000Z" },
    ],
    rules,
  );
  assert.deepEqual(
    cards.map(({ wordId, step, nextReviewAt }) => [wordId, step, nextReviewAt]),
    [
      [1, 2, NOW + 30 * MINUTE],
      [3, 1, NOW - 30 * MINUTE],
    ],
  );
});
