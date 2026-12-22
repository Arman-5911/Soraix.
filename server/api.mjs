import { directLibrary, resolveEpisode } from "./streaming.mjs";
import { externalSubtitles } from "./subtitles.mjs";
import { guardApi } from "./request-guard.mjs";
import { optimizedArtwork } from "./artwork.mjs";
import { collectWatchable } from "./watchable-collection.mjs";
import { subBackupLibrary, subBackupServers } from "./sub-backup.mjs";
import { readerImage } from "./reading-sources.mjs";
import { deliverDub } from "./dub-delivery.mjs";
import {
  resolveExtraServers,
  fallbackEpisodeLibrary,
} from "./extra-servers.mjs";
import { animeSaltLibrary, animeSaltServers } from "./animesalt.mjs";
import { resolveDonghuaServers } from "./donghua.mjs";
import {
  deliverRavok,
  extractRavokHash,
  resolveRavokHls,
} from "./ravok.mjs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import {
  universe,
  universeDetail,
  chapters,
  chapterPages,
  readyToRead,
} from "./universe.mjs";
import { hindiLibrary, englishLibrary, resolveHindi } from "./hindi.mjs";
import fs from "node:fs/promises";
import {
  ApiError,
  home,
  browse,
  detail,
  schedule,
  genres,
  safeUrl,
} from "./anilist.mjs";
export async function mediaLibrary(id) {
  if (!process.env.VIDEO_LIBRARY_PATH && !process.env.VIDEO_LIBRARY_JSON)
    return { episodes: [], configured: false };
  let library;
  try {
    library = JSON.parse(
      process.env.VIDEO_LIBRARY_JSON ||
        (await fs.readFile(process.env.VIDEO_LIBRARY_PATH, "utf8")),
    );
  } catch {
    throw new ApiError("The video library is temporarily unavailable.", 503);
  }
  const episodes = (library[String(id)]?.episodes || [])
    .filter((e) => Number.isInteger(e.number) && e.number > 0)
    .map((e) => ({
      number: e.number,
      title: String(e.title || `Episode ${e.number}`),
      introStart: Number(e.introStart) || 0,
      introEnd: Number(e.introEnd) || 0,
      sources: (e.sources || [])
        .map((s) => ({
          url: safeUrl(s.url),
          quality: String(s.quality || "Original"),
          language: String(s.language || "Original"),
          server: String(s.server || "Primary"),
          audio: ["sub", "dub", "hi"].includes(s.audio) ? s.audio : null,
          type:
            s.type === "hls" || /\.m3u8(?:\?|$)/i.test(s.url || "")
              ? "hls"
              : "file",
        }))
        .filter((s) => s.url),
      captions: (e.captions || [])
        .map((c) => ({
          url: safeUrl(c.url),
          language: String(c.language || "en"),
          label: String(c.label || "Captions"),
          audio: ["sub", "dub", "hi"].includes(c.audio) ? c.audio : null,
        }))
        .filter((c) => c.url),
    }))
    .filter((e) => e.sources.length)
    .map((e) => ({
      ...e,
      availableLanguages: [
        ...new Set(e.sources.map((s) => s.audio).filter(Boolean)),
      ],
      ...(e.sources.some((s) => s.audio) ? { provider: "audio" } : {}),
    }));
  return {
    episodes: episodes.sort((a, b) => a.number - b.number),
    configured: true,
  };
}
export async function availableMedia(
  id,
  anime,
  { includeExtras = false } = {},
) {
  const [base, hindi, english, backup, salt] = await Promise.allSettled([
    baseMedia(id, anime),
    hindiLibrary(id, anime),
    englishLibrary(id, anime),
    subBackupLibrary(id),
    animeSaltLibrary(id, anime),
  ]);
  if (
    base.status === "rejected" &&
    !(hindi.status === "fulfilled" && hindi.value.episodes.length) &&
    !(english.status === "fulfilled" && english.value.episodes.length) &&
    !(backup.status === "fulfilled" && backup.value.episodes.length) &&
    !(salt.status === "fulfilled" && salt.value.episodes.length)
  ) {
    if (includeExtras && process.env.STREAMING_PROVIDER !== "none") {
      const fallback = await fallbackEpisodeLibrary(id, anime);
      if (fallback.episodes.length) return fallback;
    }
    throw base.reason;
  }
  let media = base.status === "fulfilled" ? base.value : { episodes: [] };
  if (backup.status === "fulfilled" && backup.value.episodes.length)
    media = {
      ...media,
      ...mergeAudioLibraries(backup.value, media),
      provider: "SoraiX sources",
    };
  if (salt.status === "fulfilled" && salt.value.episodes.length) {
    media = {
      ...media,
      ...mergeAudioLibraries(salt.value, media),
      provider: "SoraiX sources",
    };
  }
  if (english.status === "fulfilled" && english.value.episodes.length) {
    media = {
      ...media,
      ...mergeAudioLibraries(english.value, media),
      provider: "SoraiX sources",
    };
  }
  if (hindi.status === "fulfilled" && hindi.value.episodes.length) {
    media = {
      ...media,
      ...mergeAudioLibraries(hindi.value, media),
      provider: "SoraiX sources",
    };
  }
  if (!media.episodes?.length && process.env.STREAMING_PROVIDER !== "none") {
    const fallback = await fallbackEpisodeLibrary(id, anime);
    if (fallback.episodes.length) media = fallback;
  }
  if (
    includeExtras &&
    process.env.STREAMING_PROVIDER !== "none" &&
    /^(?:al)?[1-9]\d*$/.test(String(id)) &&
    media.episodes?.length
  ) {
    const extraLangs =
      process.env.HINDI_PROVIDER === "none" ? ["dub"] : ["dub", "hi"];
    media = {
      ...media,
      episodes: media.episodes.map((e) => ({
        ...e,
        availableLanguages: [
          ...new Set([...(e.availableLanguages || []), ...extraLangs]),
        ],
      })),
    };
  }
  return media;
}
async function baseMedia(id, anime) {
  const local = await mediaLibrary(id);
  if (local.episodes.length) {
    if (!local.episodes.some((e) => e.availableLanguages.length)) return local;
    let remote;
    try {
      remote = await directLibrary(id, anime);
    } catch {
      remote = { episodes: [] };
    }
    return {
      ...local,
      ...mergeAudioLibraries(remote, local),
      provider: "SoraiX sources",
    };
  }
  return directLibrary(id, anime);
}
export function mergeAudioLibraries(remote, local) {
  const entries = new Map(remote.episodes.map((e) => [e.number, e]));
  for (const e of local.episodes) {
    const original = entries.get(e.number);
    entries.set(e.number, {
      ...e,
      availableLanguages: [
        ...new Set([
          ...(original?.availableLanguages || []),
          ...(e.availableLanguages || []),
        ]),
      ],
    });
  }
  return {
    episodes: [...entries.values()].sort((a, b) => a.number - b.number),
  };
}
export async function resolveMedia(
  id,
  number,
  language,
  { includeExtras = false, anilistId = null, knownAnime = null } = {},
) {
  if (!["sub", "dub", "hi", "raw"].includes(language))
    throw new ApiError("Invalid audio selection.", 400);
  if (!Number.isFinite(number) || number <= 0)
    throw new ApiError("Invalid episode number.", 400);
  const local = await mediaLibrary(id);
  const episode = local.episodes.find((e) => e.number === number);
  const sources = episode?.sources.filter((s) => s.audio === language) || [];
  if (sources.length)
    return {
      episode: number,
      provider: "Configured video library",
      resolvedAt: new Date().toISOString(),
      media: {
        ...episode,
        provider: "hosted",
        audio: language,
        sources,
        captions: episode.captions.filter(
          (c) => !c.audio || c.audio === language,
        ),
      },
    };
  const dedupe = (list) => {
    const byKey = new Map();
    for (const s of list) {
      if (!s?.url) continue;
      // Avoid listing duplicate Ravok mirrors that share the same video hash.
      const ravokHash = s.url.match(/ravok\.buzz\/video\/([a-f0-9]{32})/i)?.[1]?.toLowerCase();
      const k = ravokHash ? `ravok:${ravokHash}` : s.url;
      if (!byKey.has(k)) byKey.set(k, s);
    }
    const unique = [...byKey.values()];
    // Keep dedicated single-language servers ahead of multi-audio fallbacks.
    return unique.sort((a, b) => {
      const aMulti = /multi-audio/i.test(a.name || "") ? 1 : 0;
      const bMulti = /multi-audio/i.test(b.name || "") ? 1 : 0;
      return aMulti - bMulti;
    });
  };
  if (language === "hi") {
    if (!includeExtras) return resolveHindi(id, number, "hi", knownAnime);
    const [primary, salt, extras] = await Promise.allSettled([
      resolveHindi(id, number, "hi", knownAnime),
      animeSaltServers(id, number, "hi", knownAnime),
      resolveExtraServers(id, number, "hi", anilistId),
    ]);
    const saltList = salt.status === "fulfilled" ? salt.value : [];
    const extraList = extras.status === "fulfilled" ? extras.value : [];
    if (primary.status === "fulfilled") {
      const mergedServers = dedupe([
        ...(primary.value.media.servers || []),
        ...saltList,
        ...extraList,
      ]);
      let sources = primary.value.media.sources || [];
      let provider = primary.value.provider;
      if (!sources.length) {
        const ravokHash = extractRavokHash(mergedServers);
        const nativeSource = ravokHash
          ? await resolveRavokHls(ravokHash, "hi")
          : null;
        if (nativeSource) {
          sources = [nativeSource];
          provider = "SoraiX Native Hindi HLS";
        }
      }
      return {
        ...primary.value,
        provider,
        media: {
          ...primary.value.media,
          sources,
          servers: mergedServers,
        },
      };
    }
    const merged = dedupe([...saltList, ...extraList]);
    if (merged.length) {
      const ravokHash = extractRavokHash(merged);
      const nativeSource = ravokHash
        ? await resolveRavokHls(ravokHash, "hi")
        : null;
      return {
        episode: number,
        provider: nativeSource
          ? "SoraiX Native Hindi HLS"
          : saltList.length
            ? "AnimeSalt"
            : "Hindi servers",
        resolvedAt: new Date().toISOString(),
        media: {
          provider: "direct",
          audio: "hi",
          sources: nativeSource ? [nativeSource] : [],
          captions: [],
          servers: merged,
        },
      };
    }
    const status = primary.reason?.status;
    if (status === 404)
      throw new ApiError("Hindi dub is not available for this episode yet.", 404);
    throw new ApiError("Hindi servers are temporarily busy. Please try again.", 502);
  }
  if (language === "sub" || language === "dub") {
    const isDonghua = knownAnime?.country === "CN";
    const [primary, backups, salt, extras, donghua] = await Promise.allSettled([
      language === "dub"
        ? resolveHindi(id, number, "dub", knownAnime)
        : resolveEpisode(id, number, "sub"),
      subBackupServers(id, number, language),
      includeExtras
        ? animeSaltServers(id, number, language, knownAnime)
        : Promise.resolve([]),
      includeExtras
        ? resolveExtraServers(id, number, language, anilistId)
        : Promise.resolve([]),
      includeExtras && language === "sub" && isDonghua
        ? resolveDonghuaServers(number, language, knownAnime)
        : Promise.resolve([]),
    ]);
    const extraList = extras.status === "fulfilled" ? extras.value : [];
    const saltList = salt.status === "fulfilled" ? salt.value : [];
    const backupList = backups.status === "fulfilled" ? backups.value : [];
    const donghuaList = donghua.status === "fulfilled" ? donghua.value : [];
    const ordered =
      language === "dub"
        ? [...saltList, ...extraList, ...backupList]
        : [...donghuaList, ...backupList, ...saltList, ...extraList];
    if (primary.status === "fulfilled") {
      const merged = dedupe([
        ...(primary.value.media.servers || []),
        ...ordered,
      ]);
      return {
        ...primary.value,
        media: {
          ...primary.value.media,
          servers: merged,
        },
      };
    }
    const merged = dedupe(ordered);
    if (merged.length) {
      const ravokHash =
        includeExtras && language === "dub" ? extractRavokHash(merged) : null;
      const nativeSource = ravokHash
        ? await resolveRavokHls(ravokHash, "dub")
        : null;
      return {
        episode: number,
        provider: nativeSource
          ? "SoraiX Native English HLS"
          : saltList.length
            ? "AnimeSalt"
            : extraList.length
              ? "SoraiX multi-server"
              : "Ani.pm",
        resolvedAt: new Date().toISOString(),
        media: {
          provider: "direct",
          audio: language,
          sources: nativeSource ? [nativeSource] : [],
          captions: [],
          servers: merged,
        },
      };
    }
    throw primary.reason;
  }
  return resolveEpisode(id, number, language);
}
export async function apiHandler(req, res, next) {
  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Invalid request URL." }));
    return true;
  }
  if (!url.pathname.startsWith("/api/")) {
    next?.();
    return false;
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.writeHead(405, { Allow: "GET" });
    res.end(JSON.stringify({ error: "Method not allowed." }));
    return true;
  }
  if (!guardApi(req, res, url)) return true;
  try {
    let value;
    if (url.pathname === "/api/artwork") {
      const body = await optimizedArtwork(url.searchParams.get("url"), Number(url.searchParams.get("width")));
      res.setHeader("Content-Type", "image/webp");
      res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400");
      res.end(body);
      return true;
    }
    if (/^\/api\/subtitles\/(?:\d+|al\d+)\/\d+(?:\.\d+)?$/.test(url.pathname)) {
      const parts = url.pathname.split("/");
      let captions = [];
      if (url.searchParams.get("external") !== "1") {
        try {
          const result = await resolveMedia(parts[3], Number(parts[4]), "sub");
          captions = (result.media.captions || []).filter((c) =>
            /^en(?:-|$)/i.test(c.language),
          );
        } catch {
          /* Subtitle lookup must survive a failed video provider. */
        }
      }
      let result = { captions, source: "SUB episode" };
      if (!captions.length) {
        try {
          result = await externalSubtitles(parts[3], Number(parts[4]));
        } catch {
          result = {
            captions: [],
            status: "unavailable",
            message:
              "External subtitle provider is unavailable. Retry or load an SRT/VTT file.",
          };
        }
      }
      res.end(JSON.stringify(result));
      return true;
    }
    if (url.pathname === "/api/dub-media") {
      const media = await deliverDub(url.searchParams.get("token"));
      res.setHeader("Content-Type", media.type);
      if (media.stream) {
        // Stream binary segments rather than buffering them into a function payload.
        try {
          await pipeline(Readable.from(media.stream), res);
        } catch {
          if (!res.destroyed) res.destroy();
        }
        return true;
      }
      res.end(media.data);
      return true;
    }
    if (url.pathname === "/api/ravok-media") {
      const media = await deliverRavok(
        url.searchParams.get("token"),
        url.searchParams.get("audio"),
      );
      res.setHeader("Content-Type", media.type);
      if (media.stream) {
        try {
          await pipeline(Readable.from(media.stream), res);
        } catch {
          if (!res.destroyed) res.destroy();
        }
        return true;
      }
      res.end(media.data);
      return true;
    }
    if (
      /^\/api\/reader-image\/(?:wc_[A-Z0-9]{26}|at_[A-Za-z0-9-]{1,80}_[A-Za-z0-9-]{1,80}|dm_\d{1,8}_\d{1,6}(?:\.\d{1,3})?|mp_\d{1,8}-\d{1,12}|fc_\d{1,8}_[a-fA-F0-9]{8,32})\/\d+$/.test(
        url.pathname,
      )
    ) {
      const parts = url.pathname.split("/");
      const image = await readerImage(parts[3], Number(parts[4]));
      res.setHeader("Content-Type", image.type);
      res.setHeader("Cache-Control", "public, max-age=300");
      res.end(image.data);
      return true;
    } else if (url.pathname === "/api/readable")
      value = await readyToRead(url.searchParams.get("mode"));
    else if (url.pathname === "/api/universe")
      value = await universe(url.searchParams);
    else if (/^\/api\/universe\/(?:\d+|md-[a-f0-9-]{36})$/.test(url.pathname))
      value = await universeDetail(url.pathname.split("/").at(-1));
    else if (/^\/api\/chapters\/(?:\d+|md-[a-f0-9-]{36})$/.test(url.pathname))
      value = await chapters(
        url.pathname.split("/").at(-1),
        url.searchParams.get("language") || "en",
        undefined,
        url.searchParams.get("source") || "auto",
      );
    else if (/^\/api\/pages\/[A-Za-z0-9_.-]+$/.test(url.pathname))
      value = await chapterPages(url.pathname.split("/").at(-1));
    else if (url.pathname === "/api/health")
      value = { ok: true, service: "SoraiX", version: 2 };
    else if (url.pathname === "/api/home") value = await home();
    else if (url.pathname === "/api/watchable") {
      const filters = new URLSearchParams(url.searchParams);
      filters.set("limit", "12");
      const catalog = await browse(filters);
      const { items, failures, partial } = await collectWatchable(catalog.items,
          async (a) => {
            const library = await availableMedia(a.id, a, {
              includeExtras: true,
            });
            const audio = url.searchParams.get("audio");
            const episodes = ["sub", "dub", "hi"].includes(audio)
              ? library.episodes.filter((e) =>
                  e.availableLanguages?.includes(audio),
                )
              : library.episodes;
            return episodes.length
              ? {
                  ...a,
                  playableEpisodes: episodes.length,
                  firstEpisode: episodes[0].number,
                  playbackProvider: library.provider || "Hosted",
                  availableLanguages: [
                    ...new Set(
                      library.episodes.flatMap(
                        (e) => e.availableLanguages || [],
                      ),
                    ),
                  ],
                }
              : null;
          });
      if (!items.length && partial)
        throw new ApiError(
          "Featured episode sources are unavailable. Please retry.",
          503,
        );
      value = {
        items,
        pageInfo: catalog?.pageInfo,
        partial,
        fetchedAt: new Date().toISOString(),
      };
    } else if (url.pathname === "/api/catalog")
      value = await browse(url.searchParams);
    else if (url.pathname === "/api/genres") {
      res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600");
      value = { genres };
    }
    else if (url.pathname === "/api/schedule")
      value = await schedule(url.searchParams);
    else if (url.pathname === "/api/random") {
      const p = new URLSearchParams({
        page: String(1 + Math.floor(Math.random() * 20)),
        limit: "30",
      });
      const data = await browse(p);
      value = {
        anime: data.items[Math.floor(Math.random() * data.items.length)],
      };
    } else if (/^\/api\/anime\/[^/]+$/.test(url.pathname))
      value = await detail(decodeURIComponent(url.pathname.split("/").at(-1)));
    else if (/^\/api\/media\/(?:al)?\d+$/.test(url.pathname))
      value = await availableMedia(url.pathname.split("/").at(-1), undefined, {
        includeExtras: true,
      });
    else if (/^\/api\/stream\/(?:al)?\d+\/\d+(?:\.\d+)?$/.test(url.pathname)) {
      const parts = url.pathname.split("/");
      const hintTitle = (url.searchParams.get("title") || "").slice(0, 140).trim();
      const hintRomaji = (url.searchParams.get("romaji") || "").slice(0, 140).trim();
      const hintType = (url.searchParams.get("type") || "").slice(0, 20).trim();
      const hintCountry = (url.searchParams.get("country") || "").slice(0, 4).trim().toUpperCase();
      const hintYear = Number(url.searchParams.get("year"));
      const knownAnime =
        hintTitle || hintRomaji
          ? {
              id: parts[3],
              title: {
                english: hintTitle || undefined,
                romaji: hintRomaji || undefined,
              },
              type: hintType || undefined,
              country: hintCountry || undefined,
              year:
                Number.isInteger(hintYear) && hintYear >= 1950 && hintYear <= 2100
                  ? hintYear
                  : undefined,
            }
          : null;
      value = await resolveMedia(
        parts[3],
        Number(parts[4]),
        url.searchParams.get("language") || "sub",
        {
          includeExtras: true,
          anilistId: url.searchParams.get("anilistId") || null,
          knownAnime,
        },
      );
    } else throw new ApiError("API route not found.", 404);
    if (url.pathname === "/api/watchable" && !value.partial)
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30, stale-while-revalidate=30");
    if (url.pathname === "/api/home")
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=120");
    res.end(JSON.stringify(value));
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 500;
    res.statusCode = status;
    if (status === 429) res.setHeader("Retry-After", "60");
    res.end(
      JSON.stringify({
        error:
          error instanceof ApiError
            ? error.message
            : "The server could not complete this request.",
      }),
    );
  }
  return true;
}
