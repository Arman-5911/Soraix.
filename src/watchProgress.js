export const MAX_TRACKED_ANIME = 200;
export const MAX_EPISODES_PER_ANIME = 2000;
export const MIN_RESUME_SECONDS = 5;
export const WATCHED_RATIO = 0.88;
export const WATCHED_TAIL_SECONDS = 90;

const ALLOWED_AUDIO = new Set(["sub", "dub", "hi"]);
const ALLOWED_SOURCES = new Set(["hosted", "direct", "youtube", "external"]);

export function formatTimestamp(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function parseTimeParam(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim().toLowerCase();
  if (!raw) return null;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? Math.floor(num) : null;
  }
  if (/^\d{1,2}(?::\d{1,2}){1,2}$/.test(raw)) {
    const parts = raw.split(":").map(Number);
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(raw);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    return (Number(hms[1]) || 0) * 3600 + (Number(hms[2]) || 0) * 60 + (Number(hms[3]) || 0);
  }
  return null;
}

export function isEpisodeCompleted({ position = 0, duration = 0, ended = false } = {}) {
  if (ended === true) return true;
  const pos = Number(position) || 0;
  const dur = Number(duration) || 0;
  if (!(dur > 0) || pos <= 0) return false;
  if (pos / dur >= WATCHED_RATIO) return true;
  if (dur > 180 && dur - pos <= WATCHED_TAIL_SECONDS) return true;
  return false;
}

export function normalizeEpisodeEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const pos = Number(raw.position);
  const dur = Number(raw.duration);
  const position = Number.isFinite(pos) && pos >= 0 ? Math.floor(pos * 10) / 10 : 0;
  const duration = Number.isFinite(dur) && dur >= 0 ? Math.floor(dur * 10) / 10 : 0;
  const status =
    raw.status === "watched" || isEpisodeCompleted({ position, duration, ended: raw.ended })
      ? "watched"
      : "watching";
  const updatedAt = Number.isFinite(Number(raw.updatedAt))
    ? Number(raw.updatedAt)
    : Date.now();
  const audio = ALLOWED_AUDIO.has(raw.audio) ? raw.audio : null;
  const source = ALLOWED_SOURCES.has(raw.source) ? raw.source : null;
  return {
    position,
    duration,
    status,
    updatedAt,
    ...(audio ? { audio } : {}),
    ...(source ? { source } : {}),
    ...(raw.manual ? { manual: true } : {}),
  };
}

export function normalizeEpisodeProgressMap(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result = {};
  const animeKeys = Object.keys(raw).slice(0, MAX_TRACKED_ANIME);
  for (const animeKey of animeKeys) {
    const epMap = raw[animeKey];
    if (!epMap || typeof epMap !== "object" || Array.isArray(epMap)) continue;
    const cleanEps = {};
    const epKeys = Object.keys(epMap).slice(0, MAX_EPISODES_PER_ANIME);
    for (const epKey of epKeys) {
      const epNum = Number(epKey);
      if (!Number.isFinite(epNum) || epNum <= 0) continue;
      const entry = normalizeEpisodeEntry(epMap[epKey]);
      if (entry) cleanEps[String(epNum)] = entry;
    }
    if (Object.keys(cleanEps).length > 0) result[String(animeKey)] = cleanEps;
  }
  return result;
}

export function mergeEpisodeProgressMaps(existing, incoming) {
  const base = normalizeEpisodeProgressMap(existing);
  const extra = normalizeEpisodeProgressMap(incoming);
  const merged = { ...base };
  for (const [animeId, epMap] of Object.entries(extra)) {
    const target = { ...(merged[animeId] || {}) };
    for (const [epKey, entry] of Object.entries(epMap)) {
      const prev = target[epKey];
      if (!prev) {
        target[epKey] = entry;
      } else {
        const latest = entry.updatedAt >= prev.updatedAt ? entry : prev;
        const isWatched = prev.status === "watched" || entry.status === "watched";
        target[epKey] = {
          ...latest,
          status: isWatched ? "watched" : latest.status,
          updatedAt: Math.max(prev.updatedAt, entry.updatedAt),
        };
      }
    }
    merged[animeId] = target;
  }
  return merged;
}

function getFallbackEntry(historyEntry, episodeNumber) {
  if (!historyEntry || Number(historyEntry.episode) !== Number(episodeNumber)) return null;
  return normalizeEpisodeEntry({
    position: historyEntry.position,
    duration: historyEntry.duration,
    ended: historyEntry.ended,
    status: historyEntry.status,
    updatedAt: historyEntry.timestamp,
    audio: historyEntry.audio,
    source: historyEntry.source,
  });
}

export function getEpisodeStatus(episodeProgress, animeId, episodeNumber, historyEntry = null) {
  const epNum = Number(episodeNumber);
  if (animeId == null || !Number.isFinite(epNum) || epNum <= 0) {
    return { status: "unwatched", position: 0, duration: 0, percent: 0, audio: null, manual: false };
  }
  const stored = episodeProgress?.[String(animeId)]?.[String(epNum)];
  const entry = stored ? normalizeEpisodeEntry(stored) : getFallbackEntry(historyEntry, epNum);
  if (!entry) {
    return { status: "unwatched", position: 0, duration: 0, percent: 0, audio: null, manual: false };
  }
  if (entry.status === "watched") {
    return {
      status: "watched",
      position: entry.position,
      duration: entry.duration,
      percent: 100,
      audio: entry.audio || null,
      manual: !!entry.manual,
    };
  }
  if (entry.position >= MIN_RESUME_SECONDS || (entry.duration > 0 && entry.position > 0)) {
    const percent = entry.duration > 0
      ? Math.max(2, Math.min(99, Math.round((entry.position / entry.duration) * 100)))
      : 0;
    if (entry.position >= MIN_RESUME_SECONDS) {
      return {
        status: "watching",
        position: entry.position,
        duration: entry.duration,
        percent,
        audio: entry.audio || null,
        manual: false,
      };
    }
  }
  return { status: "unwatched", position: 0, duration: entry.duration, percent: 0, audio: entry.audio || null, manual: false };
}

export function getEpisodeResumePosition({
  episodeProgress,
  historyEntry,
  animeId,
  episodeNumber,
} = {}) {
  const info = getEpisodeStatus(episodeProgress, animeId, episodeNumber, historyEntry);
  if (info.status === "watching" && info.position >= MIN_RESUME_SECONDS) {
    return info.position;
  }
  return 0;
}

export function resolveResumeTarget({
  episodes = [],
  historyEntry = null,
  episodeProgress = {},
  animeId,
} = {}) {
  if (!Array.isArray(episodes) || episodes.length === 0) {
    return { episode: null, position: 0, duration: 0, resumed: false, advanced: false, audio: null };
  }

  let anchorEp = null;
  let anchorEntry = null;
  const epMap = animeId != null ? episodeProgress?.[String(animeId)] : null;

  if (historyEntry && Number.isFinite(Number(historyEntry.episode)) && Number(historyEntry.episode) > 0) {
    anchorEp = Number(historyEntry.episode);
    const stored = epMap?.[String(anchorEp)];
    anchorEntry = stored ? normalizeEpisodeEntry(stored) : getFallbackEntry(historyEntry, anchorEp);
  }

  if (!anchorEntry && epMap && typeof epMap === "object") {
    let newest = null;
    for (const [epKey, raw] of Object.entries(epMap)) {
      const epNum = Number(epKey);
      const clean = normalizeEpisodeEntry(raw);
      if (!Number.isFinite(epNum) || epNum <= 0 || !clean) continue;
      if (!newest || clean.updatedAt > newest.entry.updatedAt) {
        newest = { epNum, entry: clean };
      }
    }
    if (newest) {
      anchorEp = newest.epNum;
      anchorEntry = newest.entry;
    }
  }

  if (!anchorEp || !anchorEntry) {
    return { episode: episodes[0], position: 0, duration: 0, resumed: false, advanced: false, audio: null };
  }

  const index = episodes.findIndex((e) => Number(e.number) === anchorEp);
  if (index < 0) {
    return { episode: episodes[0], position: 0, duration: 0, resumed: false, advanced: false, audio: null };
  }

  if (anchorEntry.status === "watched") {
    const nextEp = episodes[index + 1];
    if (nextEp) {
      return {
        episode: nextEp,
        position: 0,
        duration: 0,
        resumed: false,
        advanced: true,
        audio: anchorEntry.audio || null,
      };
    }
    return {
      episode: episodes[index],
      position: 0,
      duration: anchorEntry.duration || 0,
      resumed: false,
      advanced: false,
      audio: anchorEntry.audio || null,
    };
  }

  if (anchorEntry.position >= MIN_RESUME_SECONDS) {
    return {
      episode: episodes[index],
      position: anchorEntry.position,
      duration: anchorEntry.duration || 0,
      resumed: true,
      advanced: false,
      audio: anchorEntry.audio || null,
    };
  }

  return {
    episode: episodes[index],
    position: 0,
    duration: anchorEntry.duration || 0,
    resumed: false,
    advanced: false,
    audio: anchorEntry.audio || null,
  };
}

export function getAnimeProgressSummary({
  episodeProgress = {},
  historyEntry = null,
  animeId,
  totalEpisodes = 0,
} = {}) {
  const epMap = animeId != null ? episodeProgress?.[String(animeId)] || {} : {};
  let watchedCount = 0;
  let watchingCount = 0;
  let newest = null;

  for (const [epKey, raw] of Object.entries(epMap)) {
    const epNum = Number(epKey);
    const clean = normalizeEpisodeEntry(raw);
    if (!Number.isFinite(epNum) || epNum <= 0 || !clean) continue;
    if (clean.status === "watched") watchedCount += 1;
    else if (clean.position >= MIN_RESUME_SECONDS) watchingCount += 1;
    if (!newest || clean.updatedAt > newest.entry.updatedAt) {
      newest = { epNum, entry: clean };
    }
  }

  const fallback =
    historyEntry && Number.isFinite(Number(historyEntry.episode)) && Number(historyEntry.episode) > 0
      ? {
          epNum: Number(historyEntry.episode),
          entry: normalizeEpisodeEntry({
            position: historyEntry.position,
            duration: historyEntry.duration,
            ended: historyEntry.ended,
            status: historyEntry.status,
            updatedAt: historyEntry.timestamp,
            audio: historyEntry.audio,
            source: historyEntry.source,
          }),
        }
      : null;

  const anchor =
    fallback?.entry && (!newest || fallback.entry.updatedAt >= newest.entry.updatedAt)
      ? fallback
      : newest;

  if (!anchor?.entry) {
    return {
      hasProgress: false,
      watchedCount,
      watchingCount,
      lastEpisode: null,
      lastPosition: 0,
      lastDuration: 0,
      lastStatus: "unwatched",
      resumeEpisode: null,
      resumePosition: 0,
      audio: null,
      percent: 0,
    };
  }

  if (watchedCount === 0 && watchingCount === 0) {
    if (anchor.entry.status === "watched") watchedCount = 1;
    else if (anchor.entry.position >= MIN_RESUME_SECONDS) watchingCount = 1;
  }

  const isCompleted = anchor.entry.status === "watched";
  const hasNext = isCompleted && totalEpisodes > 0 && anchor.epNum < totalEpisodes;
  const resumeEpisode = hasNext ? anchor.epNum + 1 : anchor.epNum;
  const resumePosition = !isCompleted && anchor.entry.position >= MIN_RESUME_SECONDS ? anchor.entry.position : 0;
  const percent = isCompleted
    ? 100
    : anchor.entry.duration > 0
      ? Math.max(0, Math.min(100, Math.round((anchor.entry.position / anchor.entry.duration) * 100)))
      : 0;

  return {
    hasProgress: true,
    watchedCount,
    watchingCount,
    lastEpisode: anchor.epNum,
    lastPosition: anchor.entry.position,
    lastDuration: anchor.entry.duration,
    lastStatus: isCompleted ? "watched" : anchor.entry.position >= MIN_RESUME_SECONDS ? "watching" : "unwatched",
    resumeEpisode,
    resumePosition,
    audio: anchor.entry.audio || null,
    percent,
    hasNext,
  };
}
