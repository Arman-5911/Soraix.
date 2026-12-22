import { load } from "cheerio";
import { detail } from "./anilist.mjs";

const DEFAULT_MIRRORS = [
  "https://animesalt.cx",
  "https://animesalt.at",
  "https://animesky.app",
  "https://watchanimeworld.one",
];

function getMirrors() {
  const raw = String(process.env.ANIMESALT_MIRRORS || "").trim();
  if (!raw) return DEFAULT_MIRRORS;
  const list = raw
    .split(",")
    .map((entry) => {
      try {
        const u = new URL(entry.trim());
        if (
          u.protocol !== "https:" ||
          u.port ||
          u.username ||
          u.password ||
          /^(localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?)/i.test(
            u.hostname,
          )
        ) {
          return null;
        }
        return u.origin;
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  return list.length ? [...new Set(list)].slice(0, 8) : DEFAULT_MIRRORS;
}

const MIRRORS = DEFAULT_MIRRORS;

const ALLOWED_EMBED_HOSTS = new Set([
  "player.abyssplayer.com",
  "play.abyssplayer.com",
  "abyssplayer.com",
  "ravok.buzz",
  "filesforever.link",
  "desidubanime.p2pplay.pro",
  "vidmoly.org",
]);

const ABYSS_HOSTS = new Set([
  "player.abyssplayer.com",
  "play.abyssplayer.com",
  "abyssplayer.com",
]);

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,hi;q=0.8",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
};

const cache = new Map();
const pending = new Map();

const key = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, "")
    .replace(/\b(season|cour|part)\s*\d+\b/g, "")
    .replace(/\b\d+(st|nd|rd|th)\s+season\b/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");

const exactKey = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

const toSlug = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’‘']/g, "")
    .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, "")
    .replace(/\b(?:season|cour|part)\s*\d+\b/g, "")
    .replace(/\b\d+(?:st|nd|rd|th)\s+season\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export function detectSeasonNumber(anime) {
  const candidates = [
    anime?.title?.english,
    anime?.title?.romaji,
    ...(anime?.synonyms || []),
  ].filter(Boolean);
  for (const title of candidates) {
    const m =
      String(title).match(/\b(?:season|s)\s*(\d{1,2})\b/i) ||
      String(title).match(/\b(\d{1,2})(?:st|nd|rd|th)\s+season\b/i);
    if (m) {
      const n = Number(m[1]);
      if (Number.isInteger(n) && n > 0 && n <= 20) return n;
    }
  }
  return 1;
}

function safeEmbedUrl(raw) {
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      !ALLOWED_EMBED_HOSTS.has(url.hostname) ||
      url.port ||
      url.username ||
      url.password
    ) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function normalizeRavokEmbed(raw) {
  const direct = safeEmbedUrl(raw);
  if (direct && new URL(direct).hostname === "ravok.buzz") {
    return direct;
  }
  const zephyrix = String(raw || "").match(
    /^https:\/\/play\.zephyrix\.org\/video\/([a-f0-9]{32})$/i,
  );
  if (zephyrix) {
    return `https://ravok.buzz/video/${zephyrix[1].toLowerCase()}`;
  }
  return null;
}

function expandAbyssMirrors(rawUrl, languageLabel) {
  const safe = safeEmbedUrl(rawUrl);
  if (!safe) return [];
  const parsed = new URL(safe);
  if (!ABYSS_HOSTS.has(parsed.hostname)) {
    return [{ url: safe, name: `Mirror · ${languageLabel}`, protocol: "embed" }];
  }
  const idMatch = parsed.pathname.match(/^\/([A-Za-z0-9_-]{6,32})$/);
  if (!idMatch) {
    return [{ url: safe, name: `AbyssPlayer · ${languageLabel}`, protocol: "embed" }];
  }
  const vid = idMatch[1];
  return [
    {
      url: `https://player.abyssplayer.com/${vid}`,
      name: `AbyssPlayer · ${languageLabel}`,
      protocol: "embed",
    },
    {
      url: `https://play.abyssplayer.com/${vid}`,
      name: `AbyssPlayer Mirror · ${languageLabel}`,
      protocol: "embed",
    },
    {
      url: `https://abyssplayer.com/${vid}`,
      name: `AbyssPlayer Alt · ${languageLabel}`,
      protocol: "embed",
    },
  ];
}

function decodeHtmlEntities(value) {
  return String(value || "")
    .replace(/&#0*38;|&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'");
}

function decodeBase64Json(encodedRaw) {
  const cleaned = decodeURIComponent(decodeHtmlEntities(encodedRaw))
    .replace(/\s+/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const padded = cleaned + "=".repeat((4 - (cleaned.length % 4)) % 4);
  const decoded = Buffer.from(padded, "base64").toString("utf8");
  return JSON.parse(decoded);
}

export function extractAnimeSaltServers(html, language = "hi") {
  const $ = load(html);
  const servers = new Map();
  const add = (url, name, protocol = "embed") => {
    const safe = safeEmbedUrl(url);
    if (safe && !servers.has(safe)) {
      servers.set(safe, { url: safe, name, protocol });
    }
  };

  const targetMatches = {
    hi: /\b(hindi|hin)\b/i,
    dub: /\b(english|eng)\b/i,
    sub: /\b(japanese|jpn|sub)\b/i,
  };
  const matchLang = targetMatches[language];
  const langLabel =
    language === "hi"
      ? "Hindi DUB"
      : language === "dub"
        ? "English DUB"
        : "Japanese SUB";

  const dataLinks = [];
  $("iframe").each((_, el) => {
    const src = decodeHtmlEntities($(el).attr("src") || "");
    const dataSrc = decodeHtmlEntities($(el).attr("data-src") || "");
    for (const candidate of [src, dataSrc]) {
      if (!candidate) continue;
      if (candidate.includes("data=")) {
        dataLinks.push(candidate);
      } else {
        const ravok = normalizeRavokEmbed(candidate);
        if (ravok) {
          add(ravok, "Ravok · Multi-Audio (HI/EN/JA)", "embed");
          continue;
        }
        const safe = safeEmbedUrl(candidate);
        if (safe) {
          const host = new URL(safe).hostname;
          if (ABYSS_HOSTS.has(host)) {
            for (const entry of expandAbyssMirrors(safe, langLabel)) {
              add(entry.url, entry.name, entry.protocol);
            }
          } else {
            add(safe, `${host} · ${langLabel}`, "embed");
          }
        }
      }
    }
  });

  for (const match of html.matchAll(
    /(?:player|multi-lang-plyr)\.php\?data=([A-Za-z0-9%+/=_-]+)/g,
  )) {
    dataLinks.push(`?data=${match[1]}`);
  }
  for (const match of html.matchAll(
    /https:\/\/(?:ravok\.buzz|play\.zephyrix\.org)\/video\/([a-f0-9]{32})/gi,
  )) {
    add(
      `https://ravok.buzz/video/${match[1].toLowerCase()}`,
      "Ravok · Multi-Audio (HI/EN/JA)",
      "embed",
    );
  }

  for (const rawLink of dataLinks) {
    try {
      const encodedRaw = decodeHtmlEntities(rawLink).split("data=")[1]?.split(/[&"'\s]/)[0];
      if (!encodedRaw) continue;
      const items = decodeBase64Json(encodedRaw);
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const lang = String(item?.language || "");
        if (!matchLang || !matchLang.test(lang)) continue;
        const normalizedLink = normalizeRavokEmbed(item?.link) || item?.link;
        for (const entry of expandAbyssMirrors(normalizedLink, langLabel)) {
          add(entry.url, entry.name, entry.protocol);
        }
      }
    } catch {
      // Ignore malformed provider payloads
    }
  }

  return sortServers(servers.values());
}

async function cached(cacheKey, ttl, loader, emptyTtl = ttl) {
  const old = cache.get(cacheKey);
  if (old && old.until > Date.now()) {
    cache.delete(cacheKey);
    cache.set(cacheKey, old);
    return old.value;
  }
  if (pending.has(cacheKey)) return pending.get(cacheKey);
  const job = loader()
    .then((value) => {
      const isEmpty =
        value == null ||
        value === "" ||
        (Array.isArray(value) && value.length === 0) ||
        (Array.isArray(value?.episodes) && value.episodes.length === 0);
      const duration = isEmpty ? emptyTtl : ttl;
      if (duration > 0) {
        if (cache.size >= 300) cache.delete(cache.keys().next().value);
        cache.set(cacheKey, { value, until: Date.now() + duration });
      }
      return value;
    })
    .finally(() => pending.delete(cacheKey));
  pending.set(cacheKey, job);
  return job;
}

const MAX_HTML_BYTES = 2 * 1024 * 1024;

function isAllowedMirrorOrigin(origin, allowedMirrors) {
  return allowedMirrors.includes(origin);
}

async function fetchHtml(url, allowedMirrors = getMirrors()) {
  let currentUrl;
  try {
    currentUrl = new URL(url);
  } catch {
    return "";
  }
  if (
    currentUrl.protocol !== "https:" ||
    currentUrl.port ||
    currentUrl.username ||
    currentUrl.password ||
    !isAllowedMirrorOrigin(currentUrl.origin, allowedMirrors)
  ) {
    return "";
  }
  try {
    for (let hop = 0; hop < 3; hop += 1) {
      const response = await fetch(currentUrl.href, {
        headers: BROWSER_HEADERS,
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return "";
        const nextUrl = new URL(location, currentUrl);
        if (
          nextUrl.protocol !== "https:" ||
          nextUrl.port ||
          nextUrl.username ||
          nextUrl.password ||
          !isAllowedMirrorOrigin(nextUrl.origin, allowedMirrors)
        ) {
          return "";
        }
        currentUrl = nextUrl;
        continue;
      }
      if (!response.ok || !response.body) return "";
      const chunks = [];
      let total = 0;
      for await (const chunk of response.body) {
        total += chunk.length;
        if (total > MAX_HTML_BYTES) return "";
        chunks.push(chunk);
      }
      return Buffer.concat(chunks).toString("utf8");
    }
    return "";
  } catch {
    return "";
  }
}

function directSlugs(anime) {
  const rawNames = [
    anime?.title?.english,
    anime?.title?.romaji,
    ...(anime?.synonyms || []),
  ].filter(Boolean);
  const slugs = new Set();
  for (const name of rawNames) {
    const full = toSlug(name);
    if (full.length >= 2) slugs.add(full);
    const colonIdx = String(name).indexOf(":");
    if (colonIdx > 0) {
      const prefix = toSlug(String(name).slice(0, colonIdx));
      if (prefix.length >= 4) slugs.add(prefix);
    }
  }
  return [...slugs].slice(0, 3);
}

function slugCandidates(anime) {
  const rawNames = [
    anime?.title?.english,
    anime?.title?.romaji,
    ...(anime?.synonyms || []),
  ].filter(Boolean);
  const baseKeys = new Set(rawNames.map(key).filter(Boolean));
  const exactKeys = new Set(rawNames.map(exactKey).filter(Boolean));
  const prefixKeys = new Set();
  for (const raw of rawNames) {
    const colonIdx = String(raw).indexOf(":");
    if (colonIdx > 0) {
      const prefix = String(raw).slice(0, colonIdx).trim();
      const k = key(prefix);
      if (k.length >= 6 || prefix.split(/\s+/).length >= 2) {
        prefixKeys.add(k);
      }
    }
  }
  const cleaned = rawNames
    .map((s) =>
      String(s)
        .replace(/[’‘']/g, "")
        .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, "")
        .replace(/\b(?:season|cour|part)\s*\d+\b/gi, "")
        .replace(/\b\d+(?:st|nd|rd|th)\s+season\b/gi, "")
        .replace(/[:!?–—-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter((s) => s.length >= 2);
  const colonPrefix = rawNames
    .map((s) => String(s).split(":")[0].replace(/[’‘']/g, "").trim())
    .find((s) => s.length >= 4);
  const firstShort = cleaned[0]?.split(/\s+/)[0];
  const searchTerms = [
    ...new Set([
      ...cleaned.slice(0, 2),
      ...(colonPrefix ? [colonPrefix] : []),
      ...(firstShort && firstShort.length >= 4 ? [firstShort] : []),
    ]),
  ].slice(0, 3);
  return { baseKeys, exactKeys, prefixKeys, searchTerms };
}

async function findSeriesOnOrigin(origin, anime) {
  const { baseKeys, exactKeys, prefixKeys, searchTerms } = slugCandidates(anime);
  const isMovie = anime?.type === "Movie";
  const host = new URL(origin).hostname.replace(/\./g, "\\.");
  const hrefRegex = new RegExp(`^https://${host}/(series|movies)/([a-z0-9-]+)/?$`);
  const cacheKey = `series:${origin}:${anime?.id}:${anime?.type}:${searchTerms.join("|")}`;
  return cached(
    cacheKey,
    600_000,
    async () => {
      let best = null;
      for (const term of searchTerms) {
        const html = await fetchHtml(`${origin}/?s=${encodeURIComponent(term)}`);
        if (!html) continue;
        const $ = load(html);
        $("a[href]").each((_, el) => {
          const href = $(el).attr("href") || "";
          const m = href.match(hrefRegex);
          if (!m) return;
          const kind = m[1];
          const slug = m[2];
          if (isMovie && kind !== "movies") return;
          if (!isMovie && kind !== "series") return;
          const label =
            $(el).attr("title") ||
            $(el).find("h2,h3,.entry-title").first().text() ||
            slug.replaceAll("-", " ");
          const text = exactKey(label);
          const textKey = key(label);
          const slugClean = key(slug.replaceAll("-", " "));
          let score = 0;
          if (exactKeys.has(text)) score = 3;
          else if (baseKeys.has(textKey) || baseKeys.has(slugClean)) score = 2;
          else if (prefixKeys.has(textKey) || prefixKeys.has(slugClean)) score = 1;
          if (score > 0 && (!best || score > best.score)) {
            best = {
              score,
              origin,
              kind,
              slug,
              url: `${origin}/${kind}/${slug}/`,
              season: isMovie ? null : detectSeasonNumber(anime),
            };
          }
        });
        if (best && best.score >= 2) break;
      }
      if (!best) return null;
      return {
        origin: best.origin,
        kind: best.kind,
        slug: best.slug,
        url: best.url,
        season: best.season,
      };
    },
    15_000,
  );
}

async function findSeries(anime) {
  const mirrors = getMirrors();
  const results = await Promise.allSettled(
    mirrors.map((origin) => findSeriesOnOrigin(origin, anime)),
  );
  for (const r of results) {
    if (r.status === "fulfilled" && r.value) return r.value;
  }
  return null;
}

function sortServers(list) {
  return [...list].sort((a, b) => {
    const aMulti = a.name.includes("Multi-Audio") ? 1 : 0;
    const bMulti = b.name.includes("Multi-Audio") ? 1 : 0;
    return aMulti - bMulti;
  });
}

function parseSeriesEpisodeUrl(html, origin, slug, season, ep) {
  if (!html) return null;
  const host = new URL(origin).hostname.replace(/\./g, "\\.");
  const escapedSlug = slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`https://${host}/episode/${escapedSlug}-${season}x${ep}/?`, "i"),
    new RegExp(`/episode/${escapedSlug}-${season}x${ep}/?`, "i"),
    ...(season === 1
      ? [
          new RegExp(`https://${host}/episode/${escapedSlug}-(?:episode-)?${ep}/?`, "i"),
          new RegExp(`/episode/${escapedSlug}-(?:episode-)?${ep}/?`, "i"),
        ]
      : [
          new RegExp(
            `https://${host}/episode/${escapedSlug}-season-${season}-episode-${ep}/?`,
            "i",
          ),
          new RegExp(
            `/episode/${escapedSlug}-season-${season}-episode-${ep}/?`,
            "i",
          ),
        ]),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match) {
      const raw = match[0];
      return raw.startsWith("http")
        ? raw.endsWith("/")
          ? raw
          : `${raw}/`
        : `${origin}${raw.endsWith("/") ? raw : `${raw}/`}`;
    }
  }
  return null;
}

async function loadDirectCandidateServers(anime, ep, language) {
  const isMovie = anime?.type === "Movie";
  const season = isMovie ? null : detectSeasonNumber(anime);
  const slugs = directSlugs(anime);
  if (!slugs.length) return [];

  const mirrors = getMirrors();
  const urls = [];
  for (const origin of mirrors) {
    for (const slug of slugs.slice(0, 2)) {
      if (isMovie) {
        urls.push(`${origin}/movies/${slug}/`);
      } else {
        urls.push(`${origin}/episode/${slug}-${season}x${ep}/`);
        if (season === 1) {
          urls.push(`${origin}/episode/${slug}-episode-${ep}/`);
        }
      }
    }
  }

  const settled = await Promise.allSettled(
    urls.map(async (targetUrl) => {
      const html = await cached(
        `ephtml:${targetUrl}`,
        300_000,
        () => fetchHtml(targetUrl, mirrors),
        15_000,
      );
      return html ? extractAnimeSaltServers(html, language) : [];
    }),
  );

  const merged = new Map();
  for (const r of settled) {
    if (r.status !== "fulfilled") continue;
    for (const s of r.value) {
      if (!merged.has(s.url)) merged.set(s.url, s);
    }
  }
  return sortServers(merged.values());
}

export async function animeSaltServers(
  id,
  number,
  language = "hi",
  knownAnime = null,
) {
  if (
    process.env.HINDI_PROVIDER === "none" ||
    process.env.STREAMING_PROVIDER === "none" ||
    !["hi", "dub", "sub"].includes(language)
  ) {
    return [];
  }
  const ep = Number(number);
  if (!Number.isInteger(ep) || ep <= 0) return [];
  const cacheKey = `servers:${id}:${ep}:${language}`;
  return cached(
    cacheKey,
    300_000,
    async () => {
      let anime = knownAnime?.title ? knownAnime : null;
      if (!anime) {
        try {
          anime = (await detail(String(id))).anime;
        } catch {
          return [];
        }
      }

      // Fast path: probe direct episode/movie slugs in parallel across all 3 mirrors.
      const direct = await loadDirectCandidateServers(anime, ep, language);
      if (
        direct.some((s) => s.name.includes("AbyssPlayer")) &&
        direct.some((s) => s.url.includes("ravok.buzz"))
      ) {
        return direct;
      }

      // Fallback: search all mirrors in parallel in case the slug or episode pattern differs.
      const merged = new Map(direct.map((s) => [s.url, s]));
      const mirrors = getMirrors();
      const seriesResults = await Promise.allSettled(
        mirrors.map(async (origin) => {
          const series = await findSeriesOnOrigin(origin, anime);
          if (!series) return [];
          let targetUrl =
            series.kind === "movies"
              ? series.url
              : `${series.origin}/episode/${series.slug}-${series.season || 1}x${ep}/`;
          let html = await cached(
            `ephtml:${targetUrl}`,
            300_000,
            () => fetchHtml(targetUrl, mirrors),
            15_000,
          );
          let found = html ? extractAnimeSaltServers(html, language) : [];
          if (!found.length && series.kind !== "movies") {
            const seriesHtml = await cached(
              `serieshtml:${series.url}`,
              300_000,
              () => fetchHtml(series.url, mirrors),
              15_000,
            );
            const matchedUrl = parseSeriesEpisodeUrl(
              seriesHtml,
              series.origin,
              series.slug,
              series.season || 1,
              ep,
            );
            if (matchedUrl && matchedUrl !== targetUrl) {
              targetUrl = matchedUrl;
              html = await cached(
                `ephtml:${targetUrl}`,
                300_000,
                () => fetchHtml(targetUrl, mirrors),
                15_000,
              );
              found = html ? extractAnimeSaltServers(html, language) : [];
            }
          }
          return found;
        }),
      );
      for (const r of seriesResults) {
        if (r.status !== "fulfilled") continue;
        for (const s of r.value) {
          if (!merged.has(s.url)) merged.set(s.url, s);
        }
      }
      return sortServers(merged.values());
    },
    10_000,
  ).catch(() => []);
}

export async function animeSaltLibrary(id, knownAnime = null) {
  if (
    process.env.HINDI_PROVIDER === "none" ||
    process.env.STREAMING_PROVIDER === "none"
  ) {
    return { episodes: [] };
  }
  return cached(
    `lib:${id}`,
    600_000,
    async () => {
      let anime = knownAnime;
      if (!anime) {
        try {
          anime = (await detail(String(id))).anime;
        } catch {
          return { episodes: [] };
        }
      }
      const series = await findSeries(anime);
      if (!series) return { episodes: [] };
      if (series.kind === "movies") {
        return {
          provider: "AnimeSalt",
          episodes: [
            {
              number: 1,
              title: anime?.title?.english || "Full Movie",
              provider: "direct",
              availableLanguages: ["sub", "dub", "hi"],
            },
          ],
        };
      }
      const html = await fetchHtml(series.url);
      if (!html) return { episodes: [] };
      const season = series.season || 1;
      const nums = new Set();
      const pattern = new RegExp(
        `/episode/${series.slug}-${season}x(\\d+)/`,
        "gi",
      );
      for (const match of html.matchAll(pattern)) {
        const n = Number(match[1]);
        if (Number.isInteger(n) && n > 0 && n <= 2000) nums.add(n);
      }
      if (!nums.size) return { episodes: [] };
      return {
        provider: "AnimeSalt",
        episodes: [...nums]
          .sort((a, b) => a - b)
          .map((number) => ({
            number,
            title: `Episode ${number}`,
            provider: "direct",
            availableLanguages: ["sub", "dub", "hi"],
          })),
      };
    },
    15_000,
  ).catch(() => ({ episodes: [] }));
}
