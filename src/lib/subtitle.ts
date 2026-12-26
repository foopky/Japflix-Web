import type { LinkedWord, Scene } from "../../types/contents";

// Pure helpers for saved subtitle lines. Free of React and axios so the unit
// tests can load this file directly.

/** Link back to the moment the line was spoken, or null if we can't build one. */
export function sceneUrl(
  scene: Pick<Scene, "platform" | "videoId" | "startMs">,
): string | null {
  if (scene.platform !== "NETFLIX" || !scene.videoId) return null;
  const url = `https://www.netflix.com/watch/${encodeURIComponent(scene.videoId)}`;
  return scene.startMs == null
    ? url
    : `${url}?t=${Math.floor(scene.startMs / 1000)}`;
}

/** "Title · S1 E3 · 12:34", skipping whatever is missing. */
export function sceneLabel(
  scene: Pick<Scene, "workTitle" | "season" | "episode" | "startMs">,
): string {
  const episode = [
    scene.season == null ? "" : `S${scene.season}`,
    scene.episode == null ? "" : `E${scene.episode}`,
  ]
    .filter(Boolean)
    .join(" ");
  return [scene.workTitle, episode, formatPosition(scene.startMs)]
    .filter(Boolean)
    .join(" · ");
}

function formatPosition(ms: number | null | undefined): string {
  if (ms == null) return "";
  const total = Math.floor(ms / 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = pad(total % 60);
  return hours > 0
    ? `${hours}:${pad(minutes)}:${seconds}`
    : `${minutes}:${seconds}`;
}

/** Splits a line around the first `surface`; null when there is none to hide. */
export function splitAtSurface(
  subtitle: string,
  surface: string | null | undefined,
): { before: string; surface: string; after: string } | null {
  if (!surface) return null;
  const index = subtitle.indexOf(surface);
  if (index < 0) return null;
  return {
    before: subtitle.slice(0, index),
    surface,
    after: subtitle.slice(index + surface.length),
  };
}

export interface LineSegment {
  text: string;
  /** Index into the linked words, or null for plain text. */
  wordIndex: number | null;
}

/**
 * Cuts a line into plain and highlighted pieces. Longer surfaces claim their
 * place first, so a short one can't break up a longer word that contains it.
 */
export function highlightWords(
  subtitle: string,
  words: LinkedWord[],
): LineSegment[] {
  const taken: { start: number; end: number; wordIndex: number }[] = [];
  const longestFirst = words
    .map(({ surface }, wordIndex) => ({ surface: surface ?? "", wordIndex }))
    .filter(({ surface }) => surface)
    .sort((a, b) => b.surface.length - a.surface.length);

  for (const { surface, wordIndex } of longestFirst) {
    let start = subtitle.indexOf(surface);
    while (start >= 0) {
      const from = start;
      const end = from + surface.length;
      if (!taken.some((range) => from < range.end && range.start < end)) {
        taken.push({ start, end, wordIndex });
        break;
      }
      start = subtitle.indexOf(surface, start + 1);
    }
  }
  taken.sort((a, b) => a.start - b.start);

  const segments: LineSegment[] = [];
  let position = 0;
  for (const { start, end, wordIndex } of taken) {
    if (start > position) {
      segments.push({ text: subtitle.slice(position, start), wordIndex: null });
    }
    segments.push({ text: subtitle.slice(start, end), wordIndex });
    position = end;
  }
  if (position < subtitle.length) {
    segments.push({ text: subtitle.slice(position), wordIndex: null });
  }
  return segments;
}
