import assert from "node:assert/strict";
import { test } from "node:test";
import {
  highlightWords,
  sceneLabel,
  sceneUrl,
  splitAtSurface,
} from "./subtitle.ts";
import type { LinkedWord } from "../../types/contents.ts";

const linked = (surface: string | null) => ({ surface }) as LinkedWord;

test("scene links need Netflix and a video id", () => {
  const scene = { platform: "NETFLIX", videoId: "81234567", startMs: 754200 };
  assert.equal(sceneUrl(scene), "https://www.netflix.com/watch/81234567?t=754");
  assert.equal(
    sceneUrl({ ...scene, startMs: null }),
    "https://www.netflix.com/watch/81234567",
  );
  assert.equal(
    sceneUrl({ ...scene, startMs: 0 }),
    "https://www.netflix.com/watch/81234567?t=0",
  );
  assert.equal(sceneUrl({ ...scene, videoId: null }), null);
  assert.equal(sceneUrl({ ...scene, platform: null }), null);
});

test("scene labels skip missing parts", () => {
  assert.equal(
    sceneLabel({ workTitle: "A", season: 1, episode: 3, startMs: 754200 }),
    "A · S1 E3 · 12:34",
  );
  assert.equal(
    sceneLabel({ workTitle: "A", season: null, episode: null, startMs: null }),
    "A",
  );
});

test("only the first occurrence is blanked", () => {
  assert.deepEqual(splitAtSurface("掛けて掛ける", "掛け"), {
    before: "",
    surface: "掛け",
    after: "て掛ける",
  });
  assert.equal(splitAtSurface("電話", "掛け"), null);
  assert.equal(splitAtSurface("電話", null), null);
});

test("highlighting keeps the text intact and longer words whole", () => {
  const segments = highlightWords("電話を掛けて", [
    linked("電"),
    linked("電話"),
    linked("掛け"),
    linked(null),
  ]);
  assert.deepEqual(segments, [
    { text: "電話", wordIndex: 1 },
    { text: "を", wordIndex: null },
    { text: "掛け", wordIndex: 2 },
    { text: "て", wordIndex: null },
  ]);
});
