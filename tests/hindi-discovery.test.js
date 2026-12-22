import test from "node:test";
import assert from "node:assert/strict";
import {
  searchCandidates,
  titleMatches,
  parseHindiEpisodes,
  discoverHindi,
  hindiSearchTitles,
} from "../server/hindi-discovery.mjs";

const anime = {
  title: {
    english: "Frieren: Beyond Journey's End",
    romaji: "Sousou no Frieren",
  },
  year: 2023,
};
test("Hindi search includes aliases and plain heading cards without accepting sequels", () => {
  const metadata = { ...anime, synonyms: ["Frieren"] };
  assert.deepEqual(hindiSearchTitles(metadata), [
    "Sousou no Frieren",
    "Frieren: Beyond Journey's End",
    "Frieren",
  ]);
  assert.deepEqual(
    searchCandidates(
      '<a href="/anime/frieren/"><h3>Frieren</h3></a><a href="/anime/frieren-2/"><h3>Frieren 2</h3></a>',
      metadata,
    ),
    ["https://www.desidubanime.me/anime/frieren/"],
  );
});
test("Hindi matching excludes sequels and requires the correct year and Hindi tag", () => {
  const card = (slug, title) =>
    `<a href="https://www.desidubanime.me/anime/${slug}/" title="${title}"></a>`;
  assert.deepEqual(
    searchCandidates(
      card("frieren", "Sousou no Frieren") +
        card("frieren-2", "Sousou no Frieren 2nd Season"),
      anime,
    ),
    ["https://www.desidubanime.me/anime/frieren/"],
  );
  const html =
    '<h1><span>Frieren: Beyond Journey&#039;s End</span></h1><a href="/premiered/2023/">2023</a><meta property="article:tag" content="Hindi">';
  assert.equal(titleMatches(html, anime), true);
  assert.equal(titleMatches(html.replaceAll("2023", "2024"), anime), false);
  assert.equal(
    titleMatches(html.replace('content="Hindi"', 'content="Japanese"'), anime),
    false,
  );
});
test("episode discovery retains actual URLs and gaps, excludes unrelated links and unsafe hosts", () => {
  const row = (n, url) =>
    `<a class="episode-list-item" href="${url}"><span class="episode-list-item-number">${n}</span><span class="episode-list-item-title">A &amp; B</span></a>`;
  const episodes = parseHindiEpisodes(
    row(3, "/watch/real-episode-3/") +
      row(1, "/watch/real-episode-1/") +
      row(1, "/watch/real-episode-1/") +
      row(2, "https://evil.test/watch/real-episode-2/") +
      '<a href="/watch/unrelated/">4</a>',
  );
  assert.deepEqual(
    episodes.map((e) => e.number),
    [1, 3],
  );
  assert.equal(episodes[0].title, "A & B");
  assert.equal(
    episodes[0].hindiPage,
    "https://www.desidubanime.me/watch/real-episode-1/",
  );
});
test("new titles are automatically discovered with deduplicated requests and no invented episode URLs", async () => {
  const original = global.fetch;
  const requests = [];
  global.fetch = async (url) => {
    requests.push(String(url));
    let html;
    if (String(url).includes("admin-ajax"))
      html = JSON.stringify({
        success: true,
        data: {
          html: '<a href="https://www.desidubanime.me/anime/test-world/" title="Test World"></a>',
        },
      });
    else if (String(url).includes("/anime/"))
      html =
        '<h1><span>Test World</span></h1><meta property="article:tag" content="Hindi"><a href="/watch/special-first/">Watch</a>';
    else if (String(url).includes("/watch/"))
      html =
        '<a class="episode-list-item" href="/watch/special-first/"><span class="episode-list-item-number">1</span></a>';
    else html = '{"search_actions":"abc123"}';
    return new Response(html);
  };
  try {
    const metadata = {
      title: { english: "Test World", romaji: "Test World" },
      year: 2024,
    };
    const [a, b] = await Promise.all([
      discoverHindi("test-new", metadata),
      discoverHindi("test-new", metadata),
    ]);
    assert.equal(a.episodes.length, 1);
    assert.equal(
      a.episodes[0].hindiPage,
      "https://www.desidubanime.me/watch/special-first/",
    );
    assert.deepEqual(a, b);
    assert.equal(requests.length, 4);
  } finally {
    global.fetch = original;
  }
});

test("English-only titles are discovered without being advertised as Hindi", async () => {
  const { discoverEnglish } = await import("../server/hindi-discovery.mjs");
  const original = global.fetch;
  global.fetch = async (url) => {
    const value = String(url);
    if (value.includes("admin-ajax"))
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            html: '<a href="/anime/english-world/" title="English World"></a>',
          },
        }),
      );
    if (value.includes("/anime/"))
      return new Response(
        '<h1><span>English World</span></h1><meta property="article:tag" content="English"><a href="/watch/english-first/">Watch</a>',
      );
    if (value.includes("/watch/"))
      return new Response(
        '<a class="episode-list-item" href="/watch/english-first/"><span class="episode-list-item-number">1</span></a>',
      );
    return new Response('{"search_actions":"english123"}');
  };
  try {
    const metadata = { title: { english: "English World" } };
    const [english, hindi] = await Promise.all([
      discoverEnglish("english-only-test", metadata),
      discoverHindi("english-only-test", metadata),
    ]);
    assert.equal(english.episodes.length, 1);
    assert.deepEqual(english.episodes[0].availableLanguages, ["dub"]);
    assert.equal(hindi.episodes.length, 0);
  } finally {
    global.fetch = original;
  }
});

test("Hindi search retries with a fresh nonce and readHindi blocks disallowed hosts", async () => {
  const { readHindi } = await import("../server/hindi-discovery.mjs");
  await assert.rejects(() => readHindi("http://127.0.0.1:8080/internal"), /unavailable/);
  await assert.rejects(() => readHindi("https://evil.example/page"), /unavailable/);

  const original = global.fetch;
  let searchCalls = 0;
  let nonceCalls = 0;
  global.fetch = async (url) => {
    const value = String(url);
    if (value.includes("admin-ajax")) {
      searchCalls++;
      if (searchCalls === 1) {
        return new Response(JSON.stringify({ success: false }));
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            html: '<a href="/anime/nonce-retry-show/" title="Nonce Retry Show"></a>',
          },
        }),
      );
    }
    if (value.includes("/anime/"))
      return new Response(
        '<h1><span>Nonce Retry Show</span></h1><meta property="article:tag" content="Hindi"><a href="/watch/nonce-retry-1/">Watch</a>',
      );
    if (value.includes("/watch/"))
      return new Response(
        '<a class="episode-list-item" href="/watch/nonce-retry-1/"><span class="episode-list-item-number">1</span></a>',
      );
    nonceCalls++;
    return new Response(`{"search_actions":"nonce${nonceCalls}"}`);
  };
  try {
    const result = await discoverHindi("nonce-retry-test", {
      title: { english: "Nonce Retry Show" },
      year: 2025,
    });
    assert.equal(result.episodes.length, 1);
    assert.ok(searchCalls >= 2);
    assert.ok(nonceCalls >= 1);
  } finally {
    global.fetch = original;
  }
});

