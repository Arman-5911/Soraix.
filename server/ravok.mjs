import { ApiError } from "./anilist.mjs";

const RAVOK_ORIGIN = "https://ravok.buzz";
const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Referer: `${RAVOK_ORIGIN}/`,
};

const AUDIO_MATCH = {
  hi: { codes: ["hi", "hin"], name: /hindi/i, label: "Hindi" },
  dub: { codes: ["en", "eng"], name: /english/i, label: "English" },
  sub: { codes: ["ja", "jpn"], name: /japanese/i, label: "Japanese" },
};

const hlsCache = new Map();
const hlsPending = new Map();
const manifestCache = new Map();
const manifestPending = new Map();

export function ravokUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError("Invalid media URL.", 400);
  }
  const isMasterOrPlaylist =
    url.hostname === "ravok.buzz" &&
    /^\/(?:cdn\/)?hls\/[A-Za-z0-9/_%=.-]+$/.test(url.pathname) &&
    !url.pathname.includes("..");
  const isSegment =
    /^as-cdn\d{1,3}\.top$/.test(url.hostname) &&
    /^\/p\/[A-Za-z0-9/_.-]+$/.test(url.pathname) &&
    !url.pathname.includes("..");
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    (!isMasterOrPlaylist && !isSegment)
  ) {
    throw new ApiError("Unsupported media URL.", 400);
  }
  return url;
}

export function ravokDeliveryUrl(value, audio = null) {
  const safe = ravokUrl(value);
  const token = Buffer.from(safe.href).toString("base64url");
  const params = new URLSearchParams({ token });
  if (audio && Object.prototype.hasOwnProperty.call(AUDIO_MATCH, audio)) {
    params.set("audio", audio);
  }
  return `/api/ravok-media?${params.toString()}`;
}

export function extractRavokHash(servers = []) {
  for (const s of servers) {
    const match = String(s?.url || "").match(
      /^https:\/\/ravok\.buzz\/video\/([a-f0-9]{32})$/i,
    );
    if (match) return match[1].toLowerCase();
  }
  return null;
}

export function rewriteRavokManifest(text, base, audio = null) {
  const trimmed = text.trimStart();
  if (!trimmed.startsWith("#EXTM3U")) {
    throw new ApiError("Invalid stream manifest.", 502);
  }
  const lines = text.split("\n");
  const hasAudioTags = lines.some((l) =>
    l.startsWith("#EXT-X-MEDIA:TYPE=AUDIO"),
  );
  const target =
    audio && Object.prototype.hasOwnProperty.call(AUDIO_MATCH, audio)
      ? AUDIO_MATCH[audio]
      : null;

  if (hasAudioTags && target) {
    const matchesTarget = (line) => {
      const lang = line.match(/LANGUAGE="([^"]+)"/i)?.[1]?.toLowerCase() || "";
      const name = line.match(/NAME="([^"]+)"/i)?.[1] || "";
      return target.codes.includes(lang) || target.name.test(name);
    };
    const matched = lines.some(
      (l) => l.startsWith("#EXT-X-MEDIA:TYPE=AUDIO") && matchesTarget(l),
    );
    if (!matched) return null;

    return lines
      .filter((line) => {
        if (!line.startsWith("#EXT-X-MEDIA:TYPE=AUDIO")) return true;
        return matchesTarget(line);
      })
      .map((line) => {
        if (!line.trim()) return line;
        if (line.startsWith("#EXT-X-MEDIA:TYPE=AUDIO")) {
          const normalized = line
            .replace(/DEFAULT=(?:YES|NO)/i, "DEFAULT=YES")
            .replace(/AUTOSELECT=(?:YES|NO)/i, "AUTOSELECT=YES");
          return normalized.replace(
            /URI="([^"]+)"/g,
            (_, uri) => `URI="${ravokDeliveryUrl(new URL(uri, base).href)}"`,
          );
        }
        if (!line.startsWith("#")) {
          return ravokDeliveryUrl(new URL(line.trim(), base).href);
        }
        return line.replace(
          /URI="([^"]+)"/g,
          (_, uri) => `URI="${ravokDeliveryUrl(new URL(uri, base).href)}"`,
        );
      })
      .join("\n");
  }

  return lines
    .map((line) => {
      if (!line.trim()) return line;
      if (!line.startsWith("#")) {
        return ravokDeliveryUrl(new URL(line.trim(), base).href);
      }
      return line.replace(
        /URI="([^"]+)"/g,
        (_, uri) => `URI="${ravokDeliveryUrl(new URL(uri, base).href)}"`,
      );
    })
    .join("\n");
}

function lruGet(map, key) {
  const entry = map.get(key);
  if (entry && entry.until > Date.now()) {
    map.delete(key);
    map.set(key, entry);
    return entry.value;
  }
  return undefined;
}

function lruSet(map, key, value, ttl, max = 100) {
  if (map.size >= max) map.delete(map.keys().next().value);
  map.set(key, { value, until: Date.now() + ttl });
}

export async function resolveRavokHls(hash, language = "hi") {
  if (
    process.env.STREAMING_PROVIDER === "none" ||
    (language === "hi" && process.env.HINDI_PROVIDER === "none")
  ) {
    return null;
  }
  if (!/^[a-f0-9]{32}$/i.test(String(hash || ""))) return null;
  const target = AUDIO_MATCH[language];
  if (!target) return null;

  const key = `${hash.toLowerCase()}:${language}`;
  const cached = lruGet(hlsCache, key);
  if (cached !== undefined) return cached;
  if (hlsPending.has(key)) return hlsPending.get(key);

  const job = (async () => {
    try {
      const response = await fetch(
        `${RAVOK_ORIGIN}/player/index.php?data=${encodeURIComponent(hash)}&do=getVideo`,
        {
          method: "POST",
          headers: {
            ...BROWSER_HEADERS,
            Referer: `${RAVOK_ORIGIN}/video/${hash}`,
            "X-Requested-With": "XMLHttpRequest",
          },
          signal: AbortSignal.timeout(7000),
        },
      );
      if (!response.ok) return null;
      const data = await response.json();
      if (!data?.hls || !data?.videoSource) return null;
      const masterUrl = ravokUrl(new URL(data.videoSource, RAVOK_ORIGIN).href);

      const m3u8Res = await fetch(masterUrl, {
        headers: BROWSER_HEADERS,
        redirect: "error",
        signal: AbortSignal.timeout(7000),
      });
      if (!m3u8Res.ok) return null;
      const text = await m3u8Res.text();
      const rewritten = rewriteRavokManifest(text, masterUrl, language);
      if (!rewritten) return null;

      // Seed the manifest cache so the player's first fetch is instant.
      lruSet(manifestCache, `${masterUrl.href}|${language}`, rewritten, 25_000, 100);

      const source = {
        url: ravokDeliveryUrl(masterUrl.href, language),
        type: "hls",
        quality: "Auto",
        language: target.label,
        audio: language,
        server: "Ravok HLS",
      };
      lruSet(hlsCache, key, source, 180_000, 200);
      return source;
    } catch {
      return null;
    }
  })().finally(() => hlsPending.delete(key));

  hlsPending.set(key, job);
  return job;
}

export async function deliverRavok(token, audio = null) {
  if (!token || token.length > 8000 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    throw new ApiError("Invalid media token.", 400);
  }
  const safeAudio =
    audio && Object.prototype.hasOwnProperty.call(AUDIO_MATCH, audio)
      ? audio
      : null;
  const url = ravokUrl(Buffer.from(token, "base64url").toString("utf8"));
  const isManifest = url.hostname === "ravok.buzz";

  if (isManifest) {
    const cacheKey = `${url.href}|${safeAudio || ""}`;
    const cached = lruGet(manifestCache, cacheKey);
    if (cached !== undefined) {
      return { data: cached, type: "application/vnd.apple.mpegurl" };
    }
    if (manifestPending.has(cacheKey)) return manifestPending.get(cacheKey);

    const job = (async () => {
      const response = await fetch(url, {
        headers: BROWSER_HEADERS,
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new ApiError(
          "The stream source rejected playback. Refresh the episode to retry.",
          502,
        );
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > 4 * 1024 * 1024) {
          throw new ApiError("Stream manifest exceeds the delivery limit.", 413);
        }
        chunks.push(chunk);
      }
      const rewritten = rewriteRavokManifest(
        Buffer.concat(chunks).toString("utf8"),
        url,
        safeAudio,
      );
      if (!rewritten) {
        throw new ApiError("Requested audio track is unavailable.", 404);
      }
      lruSet(manifestCache, cacheKey, rewritten, 25_000, 100);
      return { data: rewritten, type: "application/vnd.apple.mpegurl" };
    })().finally(() => manifestPending.delete(cacheKey));

    manifestPending.set(cacheKey, job);
    return job;
  }

  const response = await fetch(url, {
    headers: BROWSER_HEADERS,
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new ApiError(
      "The stream source rejected playback. Refresh the episode to retry.",
      502,
    );
  }
  const stream = (async function* () {
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 32 * 1024 * 1024) {
        throw new ApiError("Media segment exceeds the delivery limit.", 413);
      }
      yield chunk;
    }
  })();
  return { stream, type: "video/mp2t" };
}
