"use client";

import {
  answerCard,
  buildCards,
  type Answer,
  type PendingResult,
  type ReviewCard,
} from "./review-rules";
import type {
  ReviewFolder,
  ReviewRules,
  ReviewSession,
} from "../../types/contents";

// Study state kept in the browser. The user id is part of the database name so
// two accounts on one device never see each other's cards.

const VERSION = 1;
const META_KEY = "session";
type StoreName = "meta" | "cards" | "outbox";

export interface ReviewMeta {
  rules: ReviewRules;
  folder: ReviewFolder | null;
  dailyNewWords: number;
  newWordsStudiedToday: number;
  /** Due words the server had but did not fit into this session. */
  extraDue: number;
  /** Cards the session came with, to tell "all done" from "nothing to do". */
  received: number;
  loadedAt: number;
  clockOffsetMs: number;
}

export interface ReviewSnapshot {
  meta: ReviewMeta | null;
  cards: ReviewCard[];
  unsent: number;
}

/**
 * Now, on the server's clock. Devices disagree about the time, and the backend
 * keeps whichever answer is newer, so every timestamp has to go through this.
 */
export const reviewNow = (meta: Pick<ReviewMeta, "clockOffsetMs">) =>
  Date.now() + meta.clockOffsetMs;

const connections = new Map<string, Promise<IDBDatabase>>();
const dbName = (userId: string) => `vocab-review-${userId}`;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function openDb(userId: string): Promise<IDBDatabase> {
  const existing = connections.get(userId);
  if (existing) return existing;

  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(dbName(userId), VERSION);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("meta");
      req.result.createObjectStore("cards", { keyPath: "wordId" });
      req.result.createObjectStore("outbox", { keyPath: "wordId" });
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const forget = () => connections.delete(userId);
      db.onclose = forget;
      // another tab is logging out and deleting the database: let go of it
      db.onversionchange = () => {
        forget();
        db.close();
      };
      resolve(db);
    };
  });
  connections.set(userId, opening);
  opening.catch(() => connections.delete(userId));
  return opening;
}

/** Runs `work` in one transaction and resolves once it is committed. */
async function transact<T>(
  userId: string,
  stores: StoreName[],
  mode: IDBTransactionMode,
  work: (store: (name: StoreName) => IDBObjectStore) => Promise<T>,
): Promise<T> {
  const db = await openDb(userId);
  const tx = db.transaction(stores, mode);
  const committed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  committed.catch(() => {});
  try {
    const value = await work((name) => tx.objectStore(name));
    await committed;
    return value;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // already finished
    }
    throw error;
  }
}

const readMeta = async (store: IDBObjectStore) =>
  ((await request(store.get(META_KEY))) as ReviewMeta | undefined) ?? null;

export function readSnapshot(userId: string): Promise<ReviewSnapshot> {
  return transact(
    userId,
    ["meta", "cards", "outbox"],
    "readonly",
    async (store) => ({
      meta: await readMeta(store("meta")),
      cards: (await request(store("cards").getAll())) as ReviewCard[],
      unsent: await request(store("outbox").count()),
    }),
  );
}

export const countUnsent = (userId: string): Promise<number> =>
  transact(userId, ["outbox"], "readonly", (store) =>
    request(store("outbox").count()),
  );

export const readOutbox = (userId: string): Promise<PendingResult[]> =>
  transact(
    userId,
    ["outbox"],
    "readonly",
    (store) => request(store("outbox").getAll()) as Promise<PendingResult[]>,
  );

/** Applies one answer to the card and the outbox together, or to neither. */
export function saveAnswer(
  userId: string,
  card: ReviewCard,
  answer: Answer,
): Promise<void> {
  return transact(
    userId,
    ["meta", "cards", "outbox"],
    "readwrite",
    async (store) => {
      const meta = await readMeta(store("meta"));
      // logged out from another tab: there is no session to record this in
      if (!meta) return;

      const previous = (await request(store("outbox").get(card.wordId))) as
        | PendingResult
        | undefined;
      // Reloading re-measures the clock offset, which can move time back a
      // little. A later answer must still carry a later time.
      const reviewedAtMs = Math.max(
        reviewNow(meta),
        previous ? Date.parse(previous.reviewedAt) + 1 : 0,
      );
      store("outbox").put({
        wordId: card.wordId,
        ...answer,
        reviewedAt: new Date(reviewedAtMs).toISOString(),
      });

      // Another tab may have switched folders since this card was shown. Keep
      // the answer, but don't bring the old folder's card back.
      const stored = await request(store("cards").getKey(card.wordId));
      if (stored === undefined) return;
      const next = answerCard(card, answer, reviewedAtMs, meta.rules);
      if (next) store("cards").put(next);
      else store("cards").delete(card.wordId);
    },
  );
}

/** Drops sent answers, except words answered again while they were in flight. */
export function clearSent(
  userId: string,
  sent: PendingResult[],
): Promise<void> {
  return transact(userId, ["outbox"], "readwrite", async (store) => {
    const outbox = store("outbox");
    for (const { wordId, reviewedAt } of sent) {
      const current = (await request(outbox.get(wordId))) as
        | PendingResult
        | undefined;
      if (current?.reviewedAt === reviewedAt) outbox.delete(wordId);
    }
  });
}

/** Swaps in a freshly loaded session; no card of the previous one survives. */
export function replaceSession(
  userId: string,
  session: ReviewSession,
  receivedAtMs: number,
): Promise<void> {
  const serverTime = Date.parse(session.serverTime);
  const dueReceived = session.reviews.filter(
    ({ nextReviewAt }) => nextReviewAt && Date.parse(nextReviewAt) <= serverTime,
  ).length;
  const meta: ReviewMeta = {
    rules: session.rules,
    folder: session.folder
      ? {
          id: session.folder.id,
          name: session.folder.name,
          language: session.folder.language,
        }
      : null,
    dailyNewWords: session.dailyNewWords,
    newWordsStudiedToday: session.newWordsStudiedToday,
    extraDue: Math.max(0, session.dueCount - dueReceived),
    received: session.reviews.length + session.newWords.length,
    loadedAt: receivedAtMs,
    clockOffsetMs: serverTime - receivedAtMs,
  };

  return transact(
    userId,
    ["meta", "cards", "outbox"],
    "readwrite",
    async (store) => {
      const pending = (await request(
        store("outbox").getAll(),
      )) as PendingResult[];
      store("cards").clear();
      // without a folder there is nothing to study, whatever else came along
      if (meta.folder) {
        for (const card of buildCards(session, pending, session.rules)) {
          store("cards").put(card);
        }
      }
      store("meta").put(meta, META_KEY);
    },
  );
}

/**
 * Forgets cards whose words were deleted or marked as learned elsewhere. With
 * `folderId`, only if that is the folder being studied: a word deleted from one
 * folder can still be in another.
 */
export function removeCards(
  userId: string,
  wordIds: number[],
  folderId?: number,
): Promise<void> {
  return transact(userId, ["meta", "cards"], "readwrite", async (store) => {
    if (folderId !== undefined) {
      const meta = await readMeta(store("meta"));
      if (meta?.folder?.id !== folderId) return;
    }
    for (const wordId of wordIds) store("cards").delete(wordId);
  });
}

/** The folder is gone: if it was the one being studied, ask for another. */
export function forgetFolder(userId: string, folderId: number): Promise<void> {
  return transact(userId, ["meta", "cards"], "readwrite", async (store) => {
    const meta = await readMeta(store("meta"));
    if (meta?.folder?.id !== folderId) return;
    store("cards").clear();
    store("meta").put({ ...meta, folder: null }, META_KEY);
  });
}

export async function deleteReviewDb(userId: string): Promise<void> {
  // Empty it first: deleting waits for other tabs to close their connection.
  await transact(
    userId,
    ["meta", "cards", "outbox"],
    "readwrite",
    async (store) => {
      store("meta").clear();
      store("cards").clear();
      store("outbox").clear();
    },
  );
  const db = await openDb(userId);
  connections.delete(userId);
  db.close();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(dbName(userId));
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}
