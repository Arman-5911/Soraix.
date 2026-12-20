import { load } from "cheerio";
import { ApiError } from "./anilist.mjs";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ORIGINS = {
  demonicscans: "https://demonicscans.org",
  mangapill: "https://mangapill.com",
  flamecomics: "https://flamecomics.xyz",
};

const IMAGE_RULES = {
  dm_: {
    hosts: new Set(["mangareadon.org"]),
    referer: "https://demonicscans.org/",
  },
  mp_: {
    hosts: new Set(["cdn.readdetectiveconan.com"]),
    referer: "https://mangapill.com/",
  },
  fc_: {
    hosts: new Set(["cdn.flamecomics.xyz"]),
    referer: "https://flamecomics.xyz/",
  },
};

const cache = new Map();
const pending = new Map();

const normKey = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

const searchNames = (item) => {
  const raw = [
    item?.title?.english,
    item?.title?.romaji,
    ...(item?.synonyms || []),
  ]
    .map((v) => String(v || "").trim())
    .filter((v) => v.length >= 2);
  return [...new Set(raw)].slice(0, 6);
};

async function cachedText(url, referer, { ttl = 300_000, timeout = 5500 } = {}) {
  const hit = cache.get(url);
  if (hit && hit.until > Date.now()) return hit.value;
  if (pending.has(url)) return pending.get(url);
  const task = (async () => {
    let response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(timeout),
        headers: {
          "User-Agent": UA,
          Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          ...(referer ? { Referer: referer } : {}),
        },
      });
    } catch {
      throw new ApiError("Reading source is unreachable. Try another source.", 503);
    }
    if (!response.ok) {
      throw new ApiError("Reading source is unavailable. Try another source.", 502);
    }
    const text = await response.text();
    if (/just a moment|cf-browser-verification|attention required/i.test(text.slice(0, 1500))) {
      throw new ApiError("Reading source is temporarily blocked. Try another source.", 502);
    }
    if (cache.size >= 300) cache.delete(cache.keys().next().value);
    cache.set(url, { value: text, until: Date.now() + ttl });
    return text;
  })();
  pending.set(url, task);
  try {
    return await task;
  } finally {
    pending.delete(url);
  }
}

export function isExtraChapterId(id) {
  return (
    /^dm_\d{1,8}_\d{1,6}(?:\.\d{1,3})?$/.test(id) ||
    /^mp_\d{1,8}-\d{1,12}$/.test(id) ||
    /^fc_\d{1,8}_[a-f0-9]{8,32}$/i.test(id)
  );
}

export function extraImageRule(id) {
  const prefix = String(id || "").slice(0, 3);
  return IMAGE_RULES[prefix] || null;
}

function safeCdnUrl(raw, rule) {
  try {
    const cleaned = String(raw || "").trim().replace(/ /g, "%20");
    const u = new URL(cleaned);
    if (
      u.protocol !== "https:" ||
      !rule.hosts.has(u.hostname) ||
      u.port ||
      u.username ||
      u.password
    ) {
      return null;
    }
    return u.href;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// DemonicScans (strong Manhua + Manhwa + Manga coverage)
// ---------------------------------------------------------------------------
export function matchDemonicSeries(markup, item) {
  const $ = load(markup);
  const names = new Set(searchNames(item).map(normKey));
  const candidates = new Map();
  $('a[href^="/manga/"]').each((_, el) => {
    const href = $(el).attr("href") || "";
    if (!/^\/manga\/[^/?#]+$/.test(href)) return;
    // Strip trailing view counts (4+ digits) without removing sequel numbers like "2".
    const rawText = $(el)
      .find("div, span, h3, h4")
      .first()
      .text()
      .trim() || $(el).text().trim();
    const cleaned = rawText.replace(/\s+\d{4,}[\d,.\s]*$/, "").trim();
    const fromSlug = decodeURIComponent(href.slice("/manga/".length))
      .replace(/%[0-9A-Fa-f]{2}/g, " ")
      .replace(/[-_]+/g, " ")
      .trim();
    const keys = [normKey(cleaned), normKey(fromSlug)].filter(Boolean);
    if (keys.some((k) => names.has(k))) {
      candidates.set(href, cleaned || fromSlug);
    }
  });
  return candidates.size === 1 ? ORIGINS.demonicscans + [...candidates.keys()][0] : null;
}

export function parseDemonicChapters(markup) {
  const $ = load(markup);
  const chapters = new Map();
  $('a[href*="/chaptered.php"]').each((_, el) => {
    const href = $(el).attr("href") || "";
    let u;
    try {
      u = new URL(href, ORIGINS.demonicscans);
    } catch {
      return;
    }
    if (u.origin !== ORIGINS.demonicscans || u.pathname !== "/chaptered.php") return;
    const mangaId = u.searchParams.get("manga") || "";
    const chapterNum = u.searchParams.get("chapter") || "";
    if (!/^\d{1,8}$/.test(mangaId) || !/^\d{1,6}(?:\.\d{1,3})?$/.test(chapterNum)) return;
    const id = `dm_${mangaId}_${chapterNum}`;
    if (!chapters.has(id)) {
      chapters.set(id, {
        id,
        number: chapterNum,
        title: `Chapter ${chapterNum}`,
        source: "demonicscans",
        provider: "DemonicScans",
      });
    }
  });
  return [...chapters.values()].sort(
    (a, b) => (Number(a.number) || 0) - (Number(b.number) || 0),
  );
}

async function demonicLibrary(item, language) {
  if (language !== "en")
    return { chapters: [], provider: "DemonicScans", language };
  const names = searchNames(item).slice(0, 4);
  for (let i = 0; i < names.length; i += 2) {
    const results = await Promise.allSettled(
      names.slice(i, i + 2).map(async (name) => {
        const html = await cachedText(
          `${ORIGINS.demonicscans}/search.php?manga=${encodeURIComponent(name)}`,
          ORIGINS.demonicscans + "/",
        );
        return matchDemonicSeries(html, item);
      }),
    );
    const urls = [
      ...new Set(
        results
          .filter((r) => r.status === "fulfilled")
          .map((r) => r.value)
          .filter(Boolean),
      ),
    ];
    if (urls.length > 1)
      return { chapters: [], provider: "DemonicScans", language, ambiguous: true };
    if (results.every((r) => r.status === "rejected")) throw results[0].reason;
    if (!urls[0]) continue;
    const seriesHtml = await cachedText(urls[0], ORIGINS.demonicscans + "/");
    const list = parseDemonicChapters(seriesHtml);
    return {
      chapters: list,
      provider: "DemonicScans",
      language,
      availableLanguages: list.length ? ["en"] : [],
    };
  }
  return { chapters: [], provider: "DemonicScans", language };
}

// ---------------------------------------------------------------------------
// MangaPill (clean SSR HTML for Manga + Manhua + Manhwa)
// ---------------------------------------------------------------------------
export function matchMangaPillSeries(markup, item) {
  const $ = load(markup);
  const names = new Set(searchNames(item).map(normKey));
  const candidates = new Set();
  $('a[href^="/manga/"]').each((_, el) => {
    const href = $(el).attr("href") || "";
    if (!/^\/manga\/\d+\/[^/?#]+$/.test(href)) return;
    // Skip light-novel mirrors that MangaPill indexes alongside comics.
    if (/-novel$/i.test(href)) return;
    const labels = $(el)
      .find("div.font-black, div.leading-tight, div.text-xs")
      .map((__, node) => $(node).text().trim())
      .get()
      .filter(Boolean);
    if (!labels.length) {
      const text = $(el).text().trim();
      if (text) labels.push(text);
    }
    if (labels.some((l) => !/\bnovel\b/i.test(l) && names.has(normKey(l)))) {
      candidates.add(ORIGINS.mangapill + href);
    }
  });
  return candidates.size === 1 ? [...candidates][0] : null;
}

export function parseMangaPillChapters(markup) {
  const $ = load(markup);
  const chapters = new Map();
  $('a[href^="/chapters/"]').each((_, el) => {
    const href = $(el).attr("href") || "";
    const match = /^\/chapters\/(\d{1,8}-\d{1,12})\/[^/?#]+$/.exec(href);
    if (!match) return;
    const text = $(el).text().trim();
    const num = text.match(/Chapter\s+(\d+(?:\.\d+)?)/i)?.[1];
    if (!num) return;
    const id = `mp_${match[1]}`;
    if (!chapters.has(id)) {
      chapters.set(id, {
        id,
        number: num,
        title: `Chapter ${num}`,
        source: "mangapill",
        provider: "MangaPill",
      });
    }
  });
  return [...chapters.values()].sort(
    (a, b) => (Number(a.number) || 0) - (Number(b.number) || 0),
  );
}

async function mangaPillLibrary(item, language) {
  if (language !== "en")
    return { chapters: [], provider: "MangaPill", language };
  const names = searchNames(item).slice(0, 4);
  for (let i = 0; i < names.length; i += 2) {
    const results = await Promise.allSettled(
      names.slice(i, i + 2).map(async (name) => {
        const html = await cachedText(
          `${ORIGINS.mangapill}/search?q=${encodeURIComponent(name)}`,
          ORIGINS.mangapill + "/",
        );
        return matchMangaPillSeries(html, item);
      }),
    );
    const urls = [
      ...new Set(
        results
          .filter((r) => r.status === "fulfilled")
          .map((r) => r.value)
          .filter(Boolean),
      ),
    ];
    if (urls.length > 1)
      return { chapters: [], provider: "MangaPill", language, ambiguous: true };
    if (results.every((r) => r.status === "rejected")) throw results[0].reason;
    if (!urls[0]) continue;
    const seriesHtml = await cachedText(urls[0], ORIGINS.mangapill + "/");
    const list = parseMangaPillChapters(seriesHtml);
    return {
      chapters: list,
      provider: "MangaPill",
      language,
      availableLanguages: list.length ? ["en"] : [],
    };
  }
  return { chapters: [], provider: "MangaPill", language };
}

// ---------------------------------------------------------------------------
// Flame Comics (Next.js JSON catalog — top Manhwa / Manga / Manhua)
// ---------------------------------------------------------------------------
function extractNextData(html) {
  const match = html.match(
    /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/,
  );
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

async function flameCatalog() {
  const html = await cachedText(
    `${ORIGINS.flamecomics}/browse`,
    ORIGINS.flamecomics + "/",
    { ttl: 600_000 },
  );
  const data = extractNextData(html);
  const rows = data?.props?.pageProps?.series;
  return Array.isArray(rows) ? rows : [];
}

export function matchFlameSeries(rows, item) {
  const names = new Set(searchNames(item).map(normKey));
  const matches = rows.filter((row) => {
    if (!row || !/^\d{1,8}$/.test(String(row.series_id ?? row.id ?? "")))
      return false;
    let alts = [];
    if (Array.isArray(row.altTitles)) alts = row.altTitles;
    else if (typeof row.altTitles === "string") {
      try {
        const parsed = JSON.parse(row.altTitles);
        if (Array.isArray(parsed)) alts = parsed;
      } catch {
        alts = row.altTitles.split(/[,|;\n]/);
      }
    }
    return [row.title, ...alts].some((t) => names.has(normKey(t)));
  });
  return matches.length === 1 ? matches[0] : null;
}

async function flameLibrary(item, language) {
  if (language !== "en")
    return { chapters: [], provider: "Flame Comics", language };
  const rows = await flameCatalog();
  const hit = matchFlameSeries(rows, item);
  if (!hit) return { chapters: [], provider: "Flame Comics", language };
  const seriesId = String(hit.series_id ?? hit.id);
  const html = await cachedText(
    `${ORIGINS.flamecomics}/series/${seriesId}`,
    ORIGINS.flamecomics + "/",
  );
  const data = extractNextData(html);
  const rawChapters = data?.props?.pageProps?.chapters;
  if (!Array.isArray(rawChapters))
    return { chapters: [], provider: "Flame Comics", language };
  const seen = new Map();
  for (const row of rawChapters) {
    const token = String(row?.token || "");
    if (!/^[a-f0-9]{8,32}$/i.test(token)) continue;
    const rawNum = row?.chapter == null ? null : String(row.chapter).replace(/\.00$/, "");
    const id = `fc_${seriesId}_${token}`;
    if (!seen.has(id)) {
      seen.set(id, {
        id,
        number: rawNum,
        title: `${rawNum === null ? "Special" : `Chapter ${rawNum}`}${row.title ? ` · ${row.title}` : ""}`,
        source: "flamecomics",
        provider: "Flame Comics",
      });
    }
  }
  const list = [...seen.values()].sort(
    (a, b) => (Number(a.number) || 0) - (Number(b.number) || 0),
  );
  return {
    chapters: list,
    provider: "Flame Comics",
    language,
    availableLanguages: list.length ? ["en"] : [],
  };
}

// ---------------------------------------------------------------------------
// Public dispatchers
// ---------------------------------------------------------------------------
export async function extraReadingChapters(item, source, language = "en") {
  if (source === "demonicscans") return demonicLibrary(item, language);
  if (source === "mangapill") return mangaPillLibrary(item, language);
  if (source === "flamecomics") return flameLibrary(item, language);
  throw new ApiError("Unknown reading source.", 400);
}

export async function extraReadingPages(id) {
  const rule = extraImageRule(id);
  if (!rule || !isExtraChapterId(id))
    throw new ApiError("Invalid chapter ID.", 400);

  if (id.startsWith("dm_")) {
    const [, mangaId, chapterNum] = id.split("_");
    const html = await cachedText(
      `${ORIGINS.demonicscans}/chaptered.php?manga=${encodeURIComponent(mangaId)}&chapter=${encodeURIComponent(chapterNum)}`,
      ORIGINS.demonicscans + "/",
    );
    const $ = load(html);
    const pages = $("img.imgholder")
      .map((_, el) => safeCdnUrl($(el).attr("data-src") || $(el).attr("src"), rule))
      .get()
      .filter(Boolean);
    if (!pages.length)
      throw new ApiError("DemonicScans returned no readable pages.", 502);
    return { pages, provider: "DemonicScans" };
  }

  if (id.startsWith("mp_")) {
    const chapId = id.slice(3);
    const html = await cachedText(
      `${ORIGINS.mangapill}/chapters/${chapId}/c`,
      ORIGINS.mangapill + "/",
    );
    const $ = load(html);
    const pages = $("img.js-page, chapter-page img")
      .map((_, el) => safeCdnUrl($(el).attr("data-src") || $(el).attr("src"), rule))
      .get()
      .filter(Boolean);
    if (!pages.length)
      throw new ApiError("MangaPill returned no readable pages.", 502);
    return { pages, provider: "MangaPill" };
  }

  if (id.startsWith("fc_")) {
    const [, seriesId, token] = id.split("_");
    const html = await cachedText(
      `${ORIGINS.flamecomics}/series/${seriesId}/${token}`,
      ORIGINS.flamecomics + "/",
    );
    const data = extractNextData(html);
    const images = Object.values(data?.props?.pageProps?.chapter?.images || {});
    const pages = images
      .map((img) => {
        const name = String(img?.name || "").trim();
        if (!name || name.includes("..") || name.includes("/")) return null;
        return safeCdnUrl(
          `https://cdn.flamecomics.xyz/uploads/images/series/${seriesId}/${token}/${encodeURIComponent(name)}`,
          rule,
        );
      })
      .filter(Boolean);
    if (!pages.length)
      throw new ApiError("Flame Comics returned no readable pages.", 502);
    return { pages, provider: "Flame Comics" };
  }

  throw new ApiError("Invalid chapter ID.", 400);
}
