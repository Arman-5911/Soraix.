import { load } from "cheerio";
import { ApiError } from "./anilist.mjs";
import { deliveryUrl, dubUrl } from "./dub-delivery.mjs";

import {
  discoverHindi,
  discoverEnglish,
  readHindi as read,
  readHindiCached,
} from "./hindi-discovery.mjs";
export const hindiLibrary = discoverHindi;
export const englishLibrary = discoverEnglish;

export function extractVidmoly(html) {
  for (const match of html.matchAll(/data-embed-id="[^"]*:([^"\s]+)"/g)) {
    try {
      const url = new URL(Buffer.from(match[1], "base64").toString("utf8"));
      if (
        url.protocol === "https:" &&
        url.hostname === "vidmoly.org" &&
        /^\/embed-[a-z0-9]+\.html$/.test(url.pathname)
      )
        return url.href;
    } catch {}
  }
  return null;
}
export function extractDubServers(html, language = "hi", englishOnly = false) {
  const $ = load(html),
    servers = new Map();
  const hosts = new Set([
    "filesforever.link",
    "desidubanime.p2pplay.pro",
    "player.abyssplayer.com",
    "play.abyssplayer.com",
    "abyssplayer.com",
    "vidmoly.org",
    "ravok.buzz",
  ]);
  const addSafe = (raw, name) => {
    try {
      const normalized = String(raw || "").replace(
        /^https:\/\/play\.zephyrix\.org\/video\/([a-f0-9]{32})$/i,
        (_, hash) => `https://ravok.buzz/video/${hash.toLowerCase()}`,
      );
      const url = new URL(normalized);
      if (
        url.protocol !== "https:" ||
        !hosts.has(url.hostname) ||
        url.port ||
        url.username ||
        url.password
      )
        return;
      if (!servers.has(url.href))
        servers.set(url.href, {
          url: url.href,
          name,
        });
    } catch {}
  };
  $("[data-embed-id]").each((_, el) => {
    const node = $(el);
    try {
      const decoded = Buffer.from(
        node.attr("data-embed-id").split(":")[1] || "",
        "base64",
      )
        .toString("utf8")
        .trim();
      // Some published options contain an iframe, not a bare URL.
      // Extract only its src; never render provider HTML in our page.
      const candidate = decoded.startsWith("<")
        ? load(decoded)("iframe").first().attr("src")
        : decoded;
      const name = node.text().trim() || new URL(candidate).hostname;
      const english = /\b(english|eng)\b/i.test(name);
      if (language === "dub" && !english && !englishOnly) return;
      if (language === "hi" && english && !/\b(hindi|hin|multi)\b/i.test(name))
        return;
      addSafe(candidate, name);
    } catch {}
  });
  $("iframe").each((_, el) => {
    const src = $(el).attr("src") || "";
    const dataSrc = $(el).attr("data-src") || "";
    for (const candidate of [src, dataSrc]) {
      if (!candidate) continue;
      try {
        const host = new URL(candidate).hostname;
        addSafe(candidate, `${host} · ${language === "dub" ? "English DUB" : "Hindi DUB"}`);
      } catch {}
    }
  });
  return [...servers.values()];
}
export async function resolveHindi(id, number, language = "hi", knownAnime = null) {
  if (!["hi", "dub"].includes(language))
    throw new ApiError("Invalid dub language.", 400);
  const track = language === "dub" ? "en" : "hi";
  const library = await (language === "dub"
    ? englishLibrary(id, knownAnime)
    : hindiLibrary(id, knownAnime));
  if (!library.episodes.some((e) => e.number === number))
    throw new ApiError(`${track === "en" ? "English" : "Hindi"} dub is not available for this episode.`, 404);
  const entry = library.episodes.find((e) => e.number === number);
  const page = await readHindiCached(entry.hindiPage);
  const embed = extractVidmoly(page);
  const servers = extractDubServers(
    page,
    language,
    language === "dub" && !entry.availableLanguages.includes("hi"),
  );
  try {
    if (!embed)
      throw new ApiError(
        "No compatible Hindi server is available for this episode.",
        404,
      );
    const html = await read(embed);
    const source = html.match(
      /sources:\s*\[\s*\{\s*file:\s*['"]([^'"]+)['"]/,
    )?.[1];
    let url;
    try {
      url = new URL(source);
    } catch {
      throw new ApiError("Hindi server returned no stream.", 502);
    }
    dubUrl(url.href);
    if (!url.pathname.endsWith(".m3u8"))
      throw new ApiError("Hindi stream host is unsupported.", 502);
    const manifest = await read(url.href);
    const trackPattern =
      track === "en"
        ? /TYPE=AUDIO[^\n]*(?:LANGUAGE="(?:en|eng)"|NAME="[^"]*english[^"]*")/i
        : /TYPE=AUDIO[^\n]*(?:LANGUAGE="(?:hi|hin)"|NAME="[^"]*hindi[^"]*")/i;
    if (!manifest.startsWith("#EXTM3U") || !trackPattern.test(manifest))
      throw new ApiError(
        `This stream has no verified ${track === "en" ? "English" : "Hindi"} audio track.`,
        404,
      );
    if (language === "dub" && !servers.some((server) => server.url === embed)) {
      servers.push({
        name: "Vidmoly · English / multi-audio",
        url: embed,
        audioSelection: "manual",
      });
    }
    return {
      episode: number,
      provider: "DesiDubAnime / Vidmoly",
      resolvedAt: new Date().toISOString(),
      media: {
        provider: "direct",
        audio: language,
        audioTrackLanguage: track,
        captions: [],
        servers,
        sources: [
          {
            url: deliveryUrl(url.href),
            type: "hls",
            quality: "Auto",
            language: track === "en" ? "English" : "Hindi",
            audio: language,
            server: "Vidmoly",
          },
        ],
      },
    };
  } catch (error) {
    if (servers.length)
      return {
        episode: number,
        provider: "DesiDubAnime",
        resolvedAt: new Date().toISOString(),
        media: {
          provider: "direct",
          audio: language,
          sources: [],
          servers,
          directError:
            "Native playback is unavailable. You can retry or choose an external player.",
        },
      };
    throw new ApiError(
      `${track === "en" ? "English" : "Hindi"} direct playback is unavailable for this episode. Retry later or choose another audio version.`,
      error.status || 502,
    );
  }
}
