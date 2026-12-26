"use client";

import { isAxiosError } from "axios";
import { api } from "./api";
import {
  clearSent,
  deleteReviewDb,
  readOutbox,
  replaceSession,
} from "./review-db";
import type {
  ReviewFolder,
  ReviewSession,
  ReviewSettings,
  WordFolder,
} from "../../types/contents";

// Talks to /reviews. Answers go out in batches, never one by one, and a load
// always sends first: replacing the cards before the server knows about the
// latest answers would bring back words that were just studied.

const MAX_RESULTS = 500;
// A phone on a bad connection can hang for minutes; the answers are safe
// locally, so give up and say so instead.
const REQUEST_CONFIG = { timeout: 15000 };

/** Unsent answers could not be delivered. They are still in the outbox. */
export class SendError extends Error {
  constructor(cause: unknown) {
    super("Failed to send study records", { cause });
    this.name = "SendError";
  }
}

let localQueue: Promise<unknown> = Promise.resolve();

/** Keeps sending and loading from overlapping, across tabs as well. */
function withLock<T>(userId: string, work: () => Promise<T>): Promise<T> {
  if (navigator.locks) {
    return navigator.locks.request(`vocab-review-${userId}`, work) as Promise<T>;
  }
  // no Web Locks outside a secure context: at least queue within this tab
  const run = localQueue.then(work, work);
  localQueue = run.catch(() => {});
  return run;
}

/** 409 means another save got there first; one more try is allowed. */
async function retryConflict<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 409) return call();
    throw error;
  }
}

const channels = new Map<string, BroadcastChannel>();
function channel(userId: string): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  let found = channels.get(userId);
  if (!found) {
    found = new BroadcastChannel(`vocab-review-${userId}`);
    channels.set(userId, found);
  }
  return found;
}

/** Tells the user's other tabs that the stored study state changed. */
export function announceChange(userId: string) {
  channel(userId)?.postMessage("changed");
}

export function onOtherTabChange(userId: string, listener: () => void) {
  const target = channel(userId);
  target?.addEventListener("message", listener);
  return () => target?.removeEventListener("message", listener);
}

// Callers must hold the lock.
async function send(userId: string): Promise<void> {
  try {
    const pending = await readOutbox(userId);
    for (let start = 0; start < pending.length; start += MAX_RESULTS) {
      const results = pending.slice(start, start + MAX_RESULTS);
      await retryConflict(() =>
        api.post("/reviews/sync", { results }, REQUEST_CONFIG),
      );
      // applied, stale and notFound are all final, so 200 settles every item
      await clearSent(userId, results);
    }
    if (pending.length > 0) announceChange(userId);
  } catch (error) {
    throw new SendError(error);
  }
}

// Callers must hold the lock and have sent the outbox.
async function load(userId: string): Promise<ReviewSession> {
  const { data } = await api.get<ReviewSession>("/reviews/session", {
    ...REQUEST_CONFIG,
    params: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  });
  await replaceSession(userId, data, Date.now());
  announceChange(userId);
  return data;
}

/** Sends whatever is waiting. Makes no request when nothing is. */
export const sendRecords = (userId: string) =>
  withLock(userId, () => send(userId));

/**
 * For actions that are worth a send but shouldn't fail because of it. What
 * could not be sent stays in the outbox for the next attempt.
 */
export async function trySendRecords(userId: string): Promise<void> {
  try {
    await sendRecords(userId);
  } catch (error) {
    console.error("Failed to send study records:", error);
  }
}

export const loadSession = (userId: string) =>
  withLock(userId, async () => {
    await send(userId);
    await load(userId);
  });

/** Send, switch, reload — in that order, so no answer or card is left behind. */
export const changeFolder = (userId: string, folderId: number) =>
  withLock(userId, async () => {
    await send(userId);
    await updateReviewSettings({ folderId });
    const session = await load(userId);
    if (session.folder?.id !== folderId) {
      throw new Error("The server did not switch to the chosen folder");
    }
  });

export async function fetchReviewSettings(): Promise<ReviewSettings> {
  return (await api.get<ReviewSettings>("/reviews/settings", REQUEST_CONFIG))
    .data;
}

export async function updateReviewSettings(
  change: Partial<ReviewSettings>,
): Promise<ReviewSettings> {
  const { data } = await retryConflict(() =>
    api.put<ReviewSettings>("/reviews/settings", change, REQUEST_CONFIG),
  );
  return data;
}

/** The user's own folders, without the User object the backend embeds. */
export async function fetchOwnFolders(userId: string): Promise<ReviewFolder[]> {
  const { data } = await api.get<WordFolder[]>(
    `/folder/getfolderUser/${userId}`,
    REQUEST_CONFIG,
  );
  return data.map(({ id, name, language }) => ({ id, name, language }));
}

/** For logout and account deletion. A failure must not keep anyone signed in. */
export async function discardReviewData(userId: string): Promise<void> {
  try {
    await withLock(userId, () => deleteReviewDb(userId));
    announceChange(userId);
  } catch (error) {
    console.error("Failed to delete local study data:", error);
  }
}

/** True when a send failed because the session is over, not the network. */
export const isSignedOutError = (error: unknown) =>
  error instanceof SendError &&
  isAxiosError(error.cause) &&
  error.cause.response?.status === 401;
