import { load } from "cheerio";
import { ApiError, detail } from "./anilist.mjs";

export const HINDI_ORIGIN = "https://www.desidubanime.me";
const cache = new Map(),
  pending = new Map();
const key = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
const ALLOWED_HINDI_HOSTS = new Set([
  "www.desidubanime.me",
  "desidubanime.me",
  "vidmoly.org",
  "prx-vi-a-1.vmpx.online",
]);
const MAX_HINDI_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 3;

function safeHindiFetchUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.port
    )
      return null;
    const host = parsed.hostname.toLowerCase();
    if (
      ALLOWED_HINDI_HOSTS.has(host) ||
      (host.endsWith(".vmeas.cloud") && host.length > ".vmeas.cloud".length)
    ) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

async function readBoundedText(response, maxBytes) {
  const declared = Number(response.headers?.get?.("content-length") || 0);
  if (declared > maxBytes) throw new Error("Response too large");
  if (!response.body?.getReader) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes)
      throw new Error("Response too large");
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Response too large");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock?.();
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function readHindi(url) {
  let target = safeHindiFetchUrl(url);
  if (!target)
    throw new ApiError("Hindi server is temporarily unavailable.", 502);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await fetch(target, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept:
            "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9,hi;q=0.8",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(7500),
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.get?.("location");
        if (!location || hop === MAX_REDIRECTS) throw new Error("Redirect limit");
        const nextUrl = safeHindiFetchUrl(new URL(location, target).href);
        if (!nextUrl) throw new Error("Disallowed redirect");
        target = nextUrl;
        continue;
      }
      if (!response.ok) throw new Error("Upstream error");
      return await readBoundedText(response, MAX_HINDI_BYTES);
    }
    throw new Error("Redirect limit");
  } catch {
    throw new ApiError("Hindi server is temporarily unavailable.", 502);
  }
}
async function cached(name, ttl, get) {
  const old = cache.get(name);
  if (old?.expires > Date.now()) {
    cache.delete(name);
    cache.set(name, old);
    return old.value;
  }
  if (pending.has(name)) return pending.get(name);
  const task = get()
    .then((value) => {
      if (cache.size >= 400) cache.delete(cache.keys().next().value);
      cache.set(name, { value, expires: Date.now() + ttl });
      return value;
    })
    .finally(() => pending.delete(name));
  pending.set(name, task);
  return task;
}
export function readHindiCached(url, ttl = 120000) {
  return cached(`page:${url}`, ttl, () => readHindi(url));
}
export function providerUrl(value, section) {
  try {
    const url = new URL(value, HINDI_ORIGIN);
    return url.origin === HINDI_ORIGIN &&
      new RegExp(`^/${section}/[a-z0-9-]+/$`).test(url.pathname)
      ? url.href
      : null;
  } catch {
    return null;
  }
}
export function searchCandidates(html, anime) {
  const $ = load(html),
    matches = new Set();
  const names = new Set(
    [...Object.values(anime.title || {}), ...(anime.synonyms || [])]
      .filter(Boolean)
      .map(key),
  );
  $("a[href]").each((_, element) => {
    const a = $(element),
      url = providerUrl(a.attr("href"), "anime");
    const labels = [
      a.attr("title"),
      a.find("h3").text().trim(),
      a.find("h2").text().trim(),
      a.find("img").attr("alt"),
      a.text().trim(),
      ...a
        .find("h3 span")
        .map((_, el) => $(el).text())
        .get(),
    ];
    if (url && labels.some((value) => value && names.has(key(value))))
      matches.add(url);
  });
  return [...matches];
}
export function titleMatches(html, anime, language = "hi") {
  const $ = load(html);
  const names = new Set(
    [...Object.values(anime.title || {}), ...(anime.synonyms || [])]
      .filter(Boolean)
      .map(key),
  );
  const actual = $("h1 span")
    .map((_, e) => key($(e).text()))
    .get();
  if (!actual.length) actual.push(key($("h1").text()));
  const year = Number($('a[href*="/premiered/"]').first().text().trim());
  const hindi = $('meta[property="article:tag"]')
    .toArray()
    .some((e) =>
      (language === "any"
        ? ["hindi", "english"]
        : [language === "dub" ? "english" : "hindi"]
      ).includes($(e).attr("content")?.toLowerCase()),
    );
  return (
    hindi &&
    actual.some((name) => names.has(name)) &&
    (!year || !anime.year || year === Number(anime.year))
  );
}
export function parseHindiEpisodes(html) {
  const $ = load(html),
    entries = new Map();
  $("a.episode-list-item").each((_, el) => {
    const a = $(el),
      url = providerUrl(a.attr("href"), "watch");
    const number = Number(a.find(".episode-list-item-number").text().trim());
    if (url && Number.isFinite(number) && number > 0 && !entries.has(number))
      entries.set(number, {
        number,
        title:
          a.find(".episode-list-item-title").text().trim() ||
          `Episode ${number}`,
        provider: "audio",
        availableLanguages: ["hi"],
        hindiPage: url,
      });
  });
  return [...entries.values()].sort((a, b) => a.number - b.number);
}
async function getSearchNonce(forceRefresh = false) {
  if (forceRefresh) cache.delete("search-nonce");
  return cached("search-nonce", 300000, async () => {
    const html = await readHindi(HINDI_ORIGIN + "/");
    const value = html.match(/"search_actions"\s*:\s*"([a-z0-9]+)"/)?.[1];
    if (!value)
      throw new ApiError("Hindi search is temporarily unavailable.", 502);
    return value;
  });
}

async function search(anime, language = "hi") {
  let lastError = null;
  let hadValidResponse = false;
  for (const name of hindiSearchTitles(anime)) {
    let data = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const nonce = await getSearchNonce(attempt > 0);
        const body = await readHindi(
          `${HINDI_ORIGIN}/wp-admin/admin-ajax.php?${new URLSearchParams({ action: "instant_search", query: name, nonce })}`,
        );
        const parsed = JSON.parse(body);
        if (!parsed.success || typeof parsed.data?.html !== "string") {
          cache.delete("search-nonce");
          lastError = new ApiError(
            "Hindi search is temporarily unavailable. Retry shortly.",
            502,
          );
          continue;
        }
        data = parsed;
        hadValidResponse = true;
        break;
      } catch (err) {
        if (attempt === 0) cache.delete("search-nonce");
        lastError =
          err instanceof ApiError
            ? err
            : new ApiError("Hindi search returned an invalid response.", 502);
      }
    }
    if (!data) continue;
    const candidates = searchCandidates(data.data.html, anime).slice(0, 3);
    const settled = await Promise.allSettled(
      candidates.map(async (url) => ({ url, html: await readHindi(url) })),
    );
    const verified = [];
    for (const result of settled) {
      if (
        result.status === "fulfilled" &&
        titleMatches(result.value.html, anime, language)
      )
        verified.push(result.value);
    }
    if (verified.length === 1) return verified[0];
    if (verified.length > 1) return null;
  }
  if (!hadValidResponse && lastError) throw lastError;
  return null;
}
export function hindiSearchTitles(anime) {
  return [
    ...new Set(
      [
        anime.title?.romaji,
        anime.title?.english,
        ...(anime.synonyms || []),
      ].filter(Boolean),
    ),
  ].slice(0, 4);
}
async function discoverDubs(id, knownAnime) {
  if (process.env.HINDI_PROVIDER === "none") return { episodes: [] };
  return cached(`title:${id}`, 300000, async () => {
    const anime = knownAnime || (await detail(String(id))).anime;
    const result = await search(anime, "any");
    if (!result) return { episodes: [] };
    const $ = load(result.html);
    const hasHindi = $('meta[property="article:tag"]')
      .toArray()
      .some((e) => $(e).attr("content")?.toLowerCase() === "hindi");
    const hasEnglish = $('meta[property="article:tag"]')
      .toArray()
      .some((e) => $(e).attr("content")?.toLowerCase() === "english");
    const watch = $("a[href]")
      .map((_, el) => providerUrl($(el).attr("href"), "watch"))
      .get()
      .filter(Boolean)[0];
    if (!watch) return { episodes: [] };
    const page = await readHindi(watch);
    let episodes = parseHindiEpisodes(page);
    // A single movie can use a watch page without a numbered episode list.
    if (
      !episodes.length &&
      anime.type === "Movie" &&
      (page.includes("data-embed-id=") ||
        /abyssplayer\.com|ravok\.buzz|filesforever\.link|vidmoly\.org/i.test(
          page,
        ))
    )
      episodes = [
        {
          number: 1,
          title: anime.title.english,
          provider: "audio",
          availableLanguages: ["hi"],
          hindiPage: watch,
        },
      ];
    episodes = episodes.map((e) => ({
      ...e,
      availableLanguages: [
        ...(hasHindi ? ["hi"] : []),
        ...(hasEnglish ? ["dub"] : []),
      ],
    }));
    return {
      episodes,
      provider: "DesiDubAnime",
      discoveredAt: new Date().toISOString(),
    };
  });
}

export async function discoverHindi(id, knownAnime) {
  const library = await discoverDubs(id, knownAnime);
  return {
    ...library,
    episodes: library.episodes.filter((e) =>
      e.availableLanguages.includes("hi"),
    ),
  };
}
export async function discoverEnglish(id, knownAnime) {
  const library = await discoverDubs(id, knownAnime);
  return {
    ...library,
    episodes: library.episodes.filter((e) =>
      e.availableLanguages.includes("dub"),
    ),
  };
}
