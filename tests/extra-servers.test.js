import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveExtraServers,
  fallbackEpisodeLibrary,
} from "../server/extra-servers.mjs";

test("resolveExtraServers builds verified free SUB, English DUB, and Hindi DUB servers from IDs", async () => {
  const sub = await resolveExtraServers("52991", 1, "sub", 154587);
  assert.ok(sub.some((s) => s.url.startsWith("https://ani.pm/embed/ani/154587/1/sub?")));
  assert.ok(sub.some((s) => s.url === "https://megaplay.buzz/stream/mal/52991/1/sub"));
  assert.ok(sub.some((s) => s.url === "https://vidlink.pro/anime/52991/1/sub"));
  assert.ok(sub.some((s) => s.url === "https://vidnest.fun/anime/154587/1/sub"));
  assert.ok(sub.some((s) => s.url === "https://vidnest.fun/animepahe/154587/1/sub"));
  assert.ok(sub.some((s) => s.url === "https://embed.vidrift.net/embed/anilist/154587/1"));
  assert.ok(sub.some((s) => s.url === "https://embed.vidrift.in/embed/anilist/154587/1"));
  assert.ok(sub.some((s) => s.url === "https://player.videasy.org/anime/154587/1"));
  assert.ok(sub.some((s) => s.url === "https://zokoanime.video/stream/mal/52991/1/sub"));

  const dub = await resolveExtraServers("52991", 2, "dub", 154587);
  assert.ok(dub.some((s) => s.url === "https://megaplay.buzz/stream/mal/52991/2/dub"));
  assert.ok(dub.some((s) => s.url === "https://vidlink.pro/anime/52991/2/dub?fallback=true"));
  assert.ok(dub.some((s) => s.url === "https://vidnest.fun/anime/154587/2/dub"));
  assert.ok(dub.some((s) => s.url === "https://vidnest.fun/animepahe/154587/2/dub"));
  assert.ok(dub.some((s) => s.url === "https://embed.vidrift.net/embed/anilist/154587/2?dub=1"));
  assert.ok(dub.some((s) => s.url === "https://embed.vidrift.in/embed/anilist/154587/2?dub=1"));
  assert.ok(dub.some((s) => s.url === "https://player.videasy.org/anime/154587/2?dub=true"));
  assert.ok(dub.some((s) => s.url === "https://zokoanime.video/stream/mal/52991/2/dub"));
  assert.ok(dub.some((s) => s.url.startsWith("https://ani.pm/embed/ani/154587/2/dub?")));
  assert.ok(
    dub.findIndex((s) => s.url.includes("megaplay.buzz")) <
      dub.findIndex((s) => s.url.includes("ani.pm")),
  );
  assert.ok(dub.every((s) => !s.url.includes("/hindi") && !/Hindi/i.test(s.name)));

  const hi = await resolveExtraServers("52991", 1, "hi", 154587);
  assert.equal(hi.length, 1);
  assert.equal(hi[0].url, "https://vidnest.fun/anime/154587/1/hindi");
  assert.match(hi[0].name, /Hindi DUB/);
});

test("resolveExtraServers excludes unsupported languages and honors STREAMING_PROVIDER=none", async () => {
  assert.deepEqual(await resolveExtraServers("52991", 1, "invalid", 154587), []);
  const prev = process.env.STREAMING_PROVIDER;
  process.env.STREAMING_PROVIDER = "none";
  try {
    assert.deepEqual(await resolveExtraServers("52991", 1, "sub", 154587), []);
    assert.deepEqual(await resolveExtraServers("52991", 1, "hi", 154587), []);
    assert.deepEqual(
      await fallbackEpisodeLibrary("52991", { totalEpisodes: 12 }),
      { episodes: [] },
    );
  } finally {
    if (prev === undefined) delete process.env.STREAMING_PROVIDER;
    else process.env.STREAMING_PROVIDER = prev;
  }
});

test("fallbackEpisodeLibrary builds aired episode entries safely", async () => {
  const airing = await fallbackEpisodeLibrary("52991", {
    totalEpisodes: 24,
    nextAiringEpisode: { episode: 5 },
  });
  assert.equal(airing.episodes.length, 4);
  assert.deepEqual(airing.episodes[0].availableLanguages, ["sub", "dub", "hi"]);

  const finished = await fallbackEpisodeLibrary("52991", {
    totalEpisodes: 28,
  });
  assert.equal(finished.episodes.length, 28);
});
