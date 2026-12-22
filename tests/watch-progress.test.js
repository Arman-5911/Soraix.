import test from "node:test";
import assert from "node:assert/strict";
import {
  formatTimestamp,
  parseTimeParam,
  isEpisodeCompleted,
  normalizeEpisodeProgressMap,
  mergeEpisodeProgressMaps,
  getEpisodeStatus,
  getEpisodeResumePosition,
  resolveResumeTarget,
  getAnimeProgressSummary,
} from "../src/watchProgress.js";

test("formatTimestamp and parseTimeParam handle seconds, clock notation, and hms strings", () => {
  assert.equal(formatTimestamp(0), "0:00");
  assert.equal(formatTimestamp(5), "0:05");
  assert.equal(formatTimestamp(754.9), "12:34");
  assert.equal(formatTimestamp(3661), "1:01:01");
  assert.equal(parseTimeParam("90"), 90);
  assert.equal(parseTimeParam("4:32"), 272);
  assert.equal(parseTimeParam("1:02:10"), 3730);
  assert.equal(parseTimeParam("2m15s"), 135);
  assert.equal(parseTimeParam("invalid"), null);
});

test("isEpisodeCompleted detects ended, ratio threshold, and tail window", () => {
  assert.equal(isEpisodeCompleted({ position: 10, duration: 1440, ended: true }), true);
  assert.equal(isEpisodeCompleted({ position: 1300, duration: 1440 }), true); // ~90%
  assert.equal(isEpisodeCompleted({ position: 1360, duration: 1440 }), true); // 80s left
  assert.equal(isEpisodeCompleted({ position: 420, duration: 1440 }), false);
  assert.equal(isEpisodeCompleted({ position: 0, duration: 0 }), false);
});

test("normalizeEpisodeProgressMap and mergeEpisodeProgressMaps keep watched sticky", () => {
  const existing = {
    101: {
      1: { position: 1400, duration: 1440, status: "watched", updatedAt: 100 },
      2: { position: 300, duration: 1440, status: "watching", updatedAt: 150 },
    },
    bad: "nope",
  };
  const incoming = {
    101: {
      1: { position: 120, duration: 1440, status: "watching", updatedAt: 200 },
      2: { position: 900, duration: 1440, status: "watching", updatedAt: 220 },
      3: { position: 1440, duration: 1440, status: "watched", updatedAt: 250 },
    },
  };
  const merged = mergeEpisodeProgressMaps(existing, incoming);
  assert.equal(merged["101"]["1"].status, "watched");
  assert.equal(merged["101"]["1"].position, 120);
  assert.equal(merged["101"]["2"].position, 900);
  assert.equal(merged["101"]["3"].status, "watched");
  assert.equal(merged.bad, undefined);
});

test("getEpisodeStatus and getEpisodeResumePosition distinguish unwatched, watching, and watched", () => {
  const map = normalizeEpisodeProgressMap({
    55: {
      1: { position: 1420, duration: 1440, status: "watched", updatedAt: 10 },
      2: { position: 512, duration: 1440, status: "watching", updatedAt: 20, audio: "dub" },
      3: { position: 2, duration: 1440, status: "watching", updatedAt: 30 },
    },
  });
  const ep1 = getEpisodeStatus(map, 55, 1);
  assert.equal(ep1.status, "watched");
  assert.equal(ep1.percent, 100);
  assert.equal(getEpisodeResumePosition({ episodeProgress: map, animeId: 55, episodeNumber: 1 }), 0);

  const ep2 = getEpisodeStatus(map, 55, 2);
  assert.equal(ep2.status, "watching");
  assert.equal(ep2.audio, "dub");
  assert.equal(ep2.percent, 36);
  assert.equal(getEpisodeResumePosition({ episodeProgress: map, animeId: 55, episodeNumber: 2 }), 512);

  const ep3 = getEpisodeStatus(map, 55, 3);
  assert.equal(ep3.status, "unwatched");

  const ep4 = getEpisodeStatus(map, 55, 4);
  assert.equal(ep4.status, "unwatched");
});

test("resolveResumeTarget resumes mid-episode or advances to next episode after completion", () => {
  const episodes = [
    { key: "1", number: 1 },
    { key: "2", number: 2 },
    { key: "3", number: 3 },
  ];

  const watchingMap = {
    77: {
      2: { position: 765, duration: 1440, status: "watching", updatedAt: 500, audio: "sub" },
    },
  };
  const resumeMid = resolveResumeTarget({
    episodes,
    historyEntry: { id: 77, episode: 2, position: 765, duration: 1440, timestamp: 500, audio: "sub" },
    episodeProgress: watchingMap,
    animeId: 77,
  });
  assert.equal(resumeMid.episode.number, 2);
  assert.equal(resumeMid.position, 765);
  assert.equal(resumeMid.resumed, true);
  assert.equal(resumeMid.audio, "sub");

  const finishedMap = {
    77: {
      2: { position: 1440, duration: 1440, status: "watched", updatedAt: 600, audio: "hi" },
    },
  };
  const resumeNext = resolveResumeTarget({
    episodes,
    historyEntry: { id: 77, episode: 2, position: 1440, duration: 1440, timestamp: 600, ended: true, audio: "hi" },
    episodeProgress: finishedMap,
    animeId: 77,
  });
  assert.equal(resumeNext.episode.number, 3);
  assert.equal(resumeNext.position, 0);
  assert.equal(resumeNext.advanced, true);
  assert.equal(resumeNext.audio, "hi");

  const lastSummary = getAnimeProgressSummary({
    episodeProgress: finishedMap,
    historyEntry: { id: 77, episode: 2, position: 1440, duration: 1440, timestamp: 600, ended: true },
    animeId: 77,
    totalEpisodes: 3,
  });
  assert.equal(lastSummary.hasNext, true);
  assert.equal(lastSummary.resumeEpisode, 3);
  assert.equal(lastSummary.watchedCount, 1);
});

test("resolveResumeTarget falls back to history entry when episodeProgress is empty", () => {
  const episodes = [{ key: "1", number: 1 }, { key: "2", number: 2 }];
  const target = resolveResumeTarget({
    episodes,
    historyEntry: { id: 9, episode: 2, position: 320, duration: 1440, timestamp: 100 },
    episodeProgress: {},
    animeId: 9,
  });
  assert.equal(target.episode.number, 2);
  assert.equal(target.position, 320);
  assert.equal(target.resumed, true);
});
