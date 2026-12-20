import { detail } from "./anilist.mjs";

const positiveInt = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * Resolve deterministic free embed servers using verified MAL and AniList IDs.
 * Keeps live deployments playable even when datacenter IPs hit Cloudflare
 * challenges or the primary HLS proxy returns HTTP 5xx.
 */
export async function resolveExtraServers(
  id,
  number,
  language = "sub",
  knownAnilistId = null,
) {
  if (
    process.env.STREAMING_PROVIDER === "none" ||
    !["sub", "dub", "hi"].includes(language)
  ) {
    return [];
  }
  const ep = Number(number);
  if (!Number.isFinite(ep) || ep <= 0) return [];

  const rawId = String(id || "");
  let malId = /^al\d+$/.test(rawId) ? null : positiveInt(rawId);
  let anilistId = /^al\d+$/.test(rawId)
    ? positiveInt(rawId.slice(2))
    : positiveInt(knownAnilistId);

  if (!anilistId && malId) {
    try {
      const info = await detail(rawId);
      anilistId = positiveInt(info?.anime?.anilistId);
      malId = malId || positiveInt(info?.anime?.id);
    } catch {
      // Keep MAL-based servers available even if metadata lookup is busy.
    }
  } else if (!malId && anilistId) {
    try {
      const info = await detail(rawId);
      malId = positiveInt(info?.anime?.id);
    } catch {
      // Keep AniList-based servers available even if metadata lookup is busy.
    }
  }

  const servers = [];

  if (language === "hi") {
    if (anilistId) {
      servers.push({
        name: "VidNest · Hindi DUB",
        url: `https://vidnest.fun/anime/${anilistId}/${ep}/hindi`,
        protocol: "embed",
      });
    }
    return servers;
  }

  const label = language === "dub" ? "English DUB" : "SUB";

  if (malId) {
    servers.push({
      name: `MegaPlay · ${label}`,
      url: `https://megaplay.buzz/stream/mal/${malId}/${ep}/${language}`,
      protocol: "embed",
    });
    servers.push({
      name: `VidLink · ${label}`,
      url: `https://vidlink.pro/anime/${malId}/${ep}/${language}${language === "dub" ? "?fallback=true" : ""}`,
      protocol: "embed",
    });
  }

  if (anilistId) {
    servers.push({
      name: `VidNest · ${label}`,
      url: `https://vidnest.fun/anime/${anilistId}/${ep}/${language}`,
      protocol: "embed",
    });
    servers.push({
      name: `AnimePahe (VidNest) · ${label}`,
      url: `https://vidnest.fun/animepahe/${anilistId}/${ep}/${language}`,
      protocol: "embed",
    });
    servers.push({
      name: `VidRift · ${label}`,
      url: `https://embed.vidrift.net/embed/anilist/${anilistId}/${ep}${language === "dub" ? "?dub=1" : ""}`,
      protocol: "embed",
    });
    servers.push({
      name: `VidRift Mirror · ${label}`,
      url: `https://embed.vidrift.in/embed/anilist/${anilistId}/${ep}${language === "dub" ? "?dub=1" : ""}`,
      protocol: "embed",
    });
    servers.push({
      name: `Videasy · ${label}`,
      url: `https://player.videasy.org/anime/${anilistId}/${ep}${language === "dub" ? "?dub=true" : ""}`,
      protocol: "embed",
    });
  }

  if (malId) {
    servers.push({
      name: `Zokoanime · ${label}`,
      url: `https://zokoanime.video/stream/mal/${malId}/${ep}/${language}`,
      protocol: "embed",
    });
  }

  if (anilistId) {
    const anipmBase = `https://ani.pm/embed/ani/${anilistId}/${ep}/${language}?autonext=0&episodes=0&subtitles=en`;
    servers.push({
      name: `Ani.pm · ${label}`,
      url: anipmBase,
      protocol: "anipm",
    });
    if (language === "sub") {
      servers.push({
        name: "Ani.pm · Burned-in SUB",
        url: `${anipmBase}&hardsub=1`,
        protocol: "anipm",
      });
    }
  }

  return servers;
}

/**
 * Fallback episode list derived from anime metadata when upstream index APIs
 * are blocked/unreachable on a live deployment.
 */
export async function fallbackEpisodeLibrary(id, knownAnime = null) {
  if (process.env.STREAMING_PROVIDER === "none") return { episodes: [] };
  let anime = knownAnime;
  if (!anime) {
    try {
      anime = (await detail(String(id))).anime;
    } catch {
      return { episodes: [] };
    }
  }
  const aired =
    anime?.nextAiringEpisode?.episode > 1
      ? anime.nextAiringEpisode.episode - 1
      : positiveInt(anime?.totalEpisodes);
  const count = aired ? Math.min(aired, 1000) : 0;
  if (!count) return { episodes: [] };
  return {
    provider: "SoraiX servers",
    episodes: Array.from({ length: count }, (_, idx) => ({
      number: idx + 1,
      title: `Episode ${idx + 1}`,
      provider: "direct",
      availableLanguages: ["sub", "dub", "hi"],
    })),
  };
}
