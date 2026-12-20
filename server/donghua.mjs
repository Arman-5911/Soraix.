import { load } from "cheerio";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const SOURCES = [
  { id: "animexin", name: "AnimeXin", origin: "https://animexin.dev" },
  { id: "donghuastream", name: "DonghuaStream", origin: "https://donghuastream.org" },
  { id: "animekhor", name: "AnimeKhor", origin: "https://animekhor.org" },
];

const EMBED_ALLOWLIST = new Map([
  ["geo.dailymotion.com", "Dailymotion"],
  ["ok.ru", "OK.ru"],
  ["rumble.com", "Rumble"],
  ["odysee.com", "Odysee"],
  ["player.abyssplayer.com", "AbyssPlayer"],
  ["play.abyssplayer.com", "AbyssPlayer"],
  ["play.d.tube", "DTube"],
  ["play.streamplay.co.in", "StreamPlay"],
]);

const cache = new Map();
const pending = new Map();

const norm = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const seasonFromTitle = (text) => {
  const s = String(text || "");
  const m =
    s.match(/\bseason\s*(\d+)\b/i) ||
    s.match(/\b(\d+)(?:st|nd|rd|th)\s+season\b/i) ||
    s.match(/\bs(\d+)\b/i);
  return m ? Number(m[1]) : 1;
};

const baseSeriesTitle = (text) =>
  norm(text)
    .replace(/\bseason\s*\d+\b/g, "")
    .replace(/\b\d+(?:st|nd|rd|th)\s+season\b/g, "")
    .replace(/\bs\d+\b/g, "")
    .replace(/\bmovie\b|\bova\b|\bspecial\b|\bpart\s*\d+\b|\bnew\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

async function cachedHtml(url, { ttl = 300_000, emptyTtl = 15_000, timeout = 4500 } = {}) {
  const hit = cache.get(url);
  if (hit && hit.until > Date.now()) return hit.value;
  if (pending.has(url)) return pending.get(url);
  const job = (async () => {
    try {
      const r = await fetch(url, {
        signal: AbortSignal.timeout(timeout),
        headers: {
          "User-Agent": UA,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
      });
      if (!r.ok) return "";
      const text = await r.text();
      if (/just a moment|checking your browser|cf-browser-verification/i.test(text.slice(0, 1500))) {
        return "";
      }
      if (cache.size >= 250) cache.delete(cache.keys().next().value);
      cache.set(url, { value: text, until: Date.now() + (text ? ttl : emptyTtl) });
      return text;
    } catch {
      cache.set(url, { value: "", until: Date.now() + emptyTtl });
      return "";
    }
  })().finally(() => pending.delete(url));
  pending.set(url, job);
  return job;
}

function normalizeEmbed(raw) {
  let candidate = String(raw || "").trim();
  if (!candidate) return null;
  if (candidate.startsWith("//")) candidate = "https:" + candidate;
  try {
    const u = new URL(candidate);
    if (
      u.protocol !== "https:" ||
      !EMBED_ALLOWLIST.has(u.hostname) ||
      u.port ||
      u.username ||
      u.password
    ) {
      return null;
    }
    return { url: u.href, player: EMBED_ALLOWLIST.get(u.hostname) };
  } catch {
    return null;
  }
}

export function extractDonghuaEmbeds(html, sourceName) {
  const $ = load(html);
  const seen = new Set();
  const servers = [];
  const add = (rawUrl, label = "") => {
    if (/indonesia|\bindo\b/i.test(label)) return;
    const normalized = normalizeEmbed(rawUrl);
    if (!normalized || seen.has(normalized.url)) return;
    seen.add(normalized.url);
    servers.push({
      name: `${normalized.player} (${sourceName}) · SUB`,
      url: normalized.url,
      protocol: "embed",
    });
  };

  $("select.mirror option").each((_, el) => {
    const label = $(el).text().trim();
    const raw = $(el).attr("value") || "";
    if (!raw || raw.startsWith("http")) return;
    try {
      const decoded = Buffer.from(raw, "base64").toString("utf8");
      const src = decoded.match(/src=["']([^"']+)["']/i)?.[1];
      if (src) add(src, label);
    } catch {
      // Ignore malformed option payload
    }
  });

  if (!servers.length) {
    $("iframe").each((_, el) => {
      const src = $(el).attr("src") || $(el).attr("data-src") || "";
      add(src, "");
    });
  }

  return servers;
}

function pickSeriesLink(html, sourceOrigin, targetTitles, isMovie) {
  const $ = load(html);
  const targets = targetTitles
    .map((t) => ({ raw: norm(t), base: baseSeriesTitle(t), season: seasonFromTitle(t) }))
    .filter((t) => t.base);
  if (!targets.length) return null;

  let best = null;
  let bestScore = 0;
  $(".bsx a").each((_, el) => {
    const href = $(el).attr("href") || "";
    let u;
    try {
      u = new URL(href, sourceOrigin);
    } catch {
      return;
    }
    if (u.origin !== sourceOrigin) return;
    const text =
      $(el).attr("title") || $(el).find(".tt").first().text().trim() || $(el).text().trim();
    const candNorm = norm(text);
    const candBase = baseSeriesTitle(text);
    const candSeason = seasonFromTitle(text);
    const candMovie = /\bmovie\b|\bfilm\b/i.test(text);
    if (!candBase || candMovie !== isMovie) return;

    for (const target of targets) {
      let score = 0;
      if (candNorm === target.raw) score = 100;
      else if (candBase === target.base && candSeason === target.season) score = 85;
      else if (candBase === target.base && target.season === 1) score = 70;
      if (score > bestScore) {
        bestScore = score;
        best = u.href;
      }
    }
  });
  return bestScore >= 70 ? best : null;
}

function pickEpisodeLink(html, sourceOrigin, epNumber, isMovie) {
  const $ = load(html);
  const items = [];
  $(".eplister a").each((_, el) => {
    const href = $(el).attr("href") || "";
    const numText = $(el).find(".epl-num").text().trim();
    const fullText = $(el).text().trim();
    let u;
    try {
      u = new URL(href, sourceOrigin);
    } catch {
      return;
    }
    if (u.origin !== sourceOrigin) return;
    items.push({ href: u.href, numText, fullText });
  });
  if (!items.length) return null;
  if (isMovie) {
    return (
      items.find((i) => /\bmovie\b|\bfull\b|\bpart\s*1\b/i.test(i.numText + " " + i.fullText))
        ?.href || items[0].href
    );
  }
  const match = items.find((i) => {
    const m = i.numText.match(/^(\d+(?:\.\d+)?)\b/);
    return m && Number(m[1]) === Number(epNumber);
  });
  return match?.href || null;
}

async function resolveFromSource(source, titles, epNumber, isMovie) {
  const query = titles[0];
  if (!query) return [];
  const searchHtml = await cachedHtml(
    `${source.origin}/?s=${encodeURIComponent(query)}`,
  );
  if (!searchHtml) return [];
  const seriesUrl = pickSeriesLink(searchHtml, source.origin, titles, isMovie);
  if (!seriesUrl) return [];
  const seriesHtml = await cachedHtml(seriesUrl);
  if (!seriesHtml) return [];
  const episodeUrl = pickEpisodeLink(seriesHtml, source.origin, epNumber, isMovie);
  if (!episodeUrl) return [];
  const episodeHtml = await cachedHtml(episodeUrl);
  if (!episodeHtml) return [];
  return extractDonghuaEmbeds(episodeHtml, source.name);
}

/**
 * Resolve free verified Donghua streaming servers (AnimeXin, DonghuaStream,
 * AnimeKhor) in parallel for Chinese animation (countryOfOrigin === "CN").
 */
export async function resolveDonghuaServers(number, language = "sub", knownAnime = null) {
  if (
    process.env.STREAMING_PROVIDER === "none" ||
    language !== "sub" ||
    !knownAnime
  ) {
    return [];
  }
  const titles = [
    ...new Set(
      [knownAnime.title?.english, knownAnime.title?.romaji]
        .map((t) => String(t || "").trim())
        .filter(Boolean),
    ),
  ];
  if (!titles.length) return [];
  const isMovie = /movie/i.test(String(knownAnime.type || ""));

  const settled = await Promise.allSettled(
    SOURCES.map((source) => resolveFromSource(source, titles, number, isMovie)),
  );
  const seen = new Set();
  const out = [];
  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    for (const server of res.value) {
      if (seen.has(server.url)) continue;
      seen.add(server.url);
      out.push(server);
    }
  }
  return out;
}
