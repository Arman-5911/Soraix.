import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { persistTitle } from "./services/catalog";
import PearlPalette, { PEARL_PALETTES } from "./PearlPalette";
import {
  MIN_RESUME_SECONDS,
  MAX_TRACKED_ANIME,
  isEpisodeCompleted,
  normalizeEpisodeProgressMap,
} from "./watchProgress";
const Context = createContext(null);
export function readStore(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem("soraix-" + key));
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}
export function useLocal(key, initial) {
  const [value, setValue] = useState(() => {
    let v = readStore(key, initial);
    if (key === "history" && Array.isArray(v))
      v = v.filter((h) => ["hosted", "direct", "youtube", "external"].includes(h?.source));
    if (key === "episode-progress") return normalizeEpisodeProgressMap(v);
    return Array.isArray(initial)
      ? Array.isArray(v)
        ? v
        : initial
      : typeof v === typeof initial
        ? v
        : initial;
  });
  const current = useRef(value);
  const update = useCallback(
    (next) => {
      const resolved =
        typeof next === "function" ? next(current.current) : next;
      current.current = resolved;
      try {
        localStorage.setItem("soraix-" + key, JSON.stringify(resolved));
      } catch {}
      setValue(resolved);
    },
    [key],
  );
  return [value, update];
}
const HIDDEN_THEMES = new Set(["soraix-dark"]);
const THEME_CODES = {
  "glass": "glass",
  "pearl": "pearl",
  "midnight": "midnight",
  "dim": "dim",
  "soraix.dark": "soraix-dark",
};
export function resolveThemeCode(value) {
  const key = String(value || "").trim().toLowerCase();
  return THEME_CODES[key] || null;
}
export function AppProvider({ children }) {
  const [language, setLanguage] = useLocal("language", "EN"),
    [watchlist, setWatchlist] = useLocal("watchlist", []),
    [history, setHistory] = useLocal("history", []),
    [episodeProgress, setEpisodeProgress] = useLocal("episode-progress", {}),
    [recent, setRecent] = useLocal("searches", []),
    [storedTheme, setStoredTheme] = useLocal("theme", "glass"),
    [unlockedThemes, setUnlockedThemes] = useLocal("unlocked-themes", []),
    [storedPearlPalette, setPearlPalette] = useLocal("pearl-palette", "default"),
    [paletteOpen, setPaletteOpen] = useState(false),
    [toast, setToast] = useState("");
  const unlockedList = Array.isArray(unlockedThemes) ? unlockedThemes : [];
  const isUnlocked = useCallback(
    (id) => !HIDDEN_THEMES.has(id) || unlockedList.includes(id),
    [unlockedList],
  );
  const resolvedStoredTheme = resolveThemeCode(storedTheme) || storedTheme;
  const theme =
    HIDDEN_THEMES.has(resolvedStoredTheme) && !unlockedList.includes(resolvedStoredTheme)
      ? "glass"
      : resolvedStoredTheme;
  const pearlPalette = PEARL_PALETTES.some(([id]) => id === storedPearlPalette)
    ? storedPearlPalette : "default";
  const closePearlPalette = useCallback(() => setPaletteOpen(false), []);
  const openPearlPalette = useCallback(() => setPaletteOpen(true), []);
  const choosePearlPalette = useCallback((next) => {
    setPearlPalette(next);
    setPaletteOpen(false);
  }, [setPearlPalette]);
  const notify = useCallback((message) => setToast(message), []);
  const unlockAndApply = useCallback((id) => {
    if (HIDDEN_THEMES.has(id)) {
      setUnlockedThemes((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        return list.includes(id) ? list : [...list, id];
      });
    } else {
      // Auto-lock hidden themes whenever switching away to another theme.
      setUnlockedThemes((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const next = list.filter((entry) => !HIDDEN_THEMES.has(entry));
        return next.length === list.length ? list : next;
      });
    }
    setStoredTheme(id);
    setPaletteOpen(id === "pearl");
  }, [setUnlockedThemes, setStoredTheme]);
  const setTheme = useCallback((next) => {
    const normalized = resolveThemeCode(next) || next;
    if (HIDDEN_THEMES.has(normalized) && !isUnlocked(normalized)) {
      notify("Invalid code");
      return false;
    }
    if (!HIDDEN_THEMES.has(normalized)) {
      // Auto-lock hidden themes whenever switching away to another theme.
      setUnlockedThemes((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const filtered = list.filter((entry) => !HIDDEN_THEMES.has(entry));
        return filtered.length === list.length ? list : filtered;
      });
    }
    setStoredTheme(normalized);
    setPaletteOpen(normalized === "pearl");
    return true;
  }, [isUnlocked, setUnlockedThemes, setStoredTheme, notify]);
  const applyThemeCode = useCallback((code) => {
    const resolved = resolveThemeCode(code);
    if (!resolved) {
      notify("Invalid code");
      return false;
    }
    unlockAndApply(resolved);
    notify(HIDDEN_THEMES.has(resolved) ? "Theme unlocked" : "Theme updated");
    return true;
  }, [unlockAndApply, notify]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(""), 3200);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    document.documentElement.dataset.pearlPalette = pearlPalette;
  }, [pearlPalette]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("theme");
    if (!requested) return;
    const resolved = resolveThemeCode(requested);
    if (resolved) {
      unlockAndApply(resolved);
      if (HIDDEN_THEMES.has(resolved)) {
        notify("Theme unlocked");
        params.delete("theme");
        const qs = params.toString();
        window.history.replaceState(
          null,
          "",
          window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash,
        );
      }
    }
  }, [unlockAndApply, notify]);
  useEffect(() => {
    let buffer = "";
    const onKeyDown = (event) => {
      const target = event.target;
      const tag = target?.tagName;
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.key.length !== 1) return;
      buffer = (buffer + event.key.toLowerCase()).slice(-20);
      if (buffer.endsWith("soraix.dark")) {
        buffer = "";
        unlockAndApply("soraix-dark");
        notify("Theme unlocked");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [unlockAndApply, notify]);
  const toggleWatchlist = useCallback((id) => {
    persistTitle(id);
    const exists = watchlist.includes(id);
    setWatchlist((v) => (exists ? v.filter((x) => x !== id) : [...v, id]));
    notify(
      exists ? "Removed from your watchlist" : "Added to your SoraiX Watchlist",
    );
  }, [watchlist, setWatchlist, notify]);
  useEffect(() => {
    const syncBackup = () => {
      const nextEp = readStore("episode-progress", null);
      if (nextEp && typeof nextEp === "object" && !Array.isArray(nextEp)) {
        setEpisodeProgress(normalizeEpisodeProgressMap(nextEp));
      }
    };
    window.addEventListener("soraix:backup-imported", syncBackup);
    return () => window.removeEventListener("soraix:backup-imported", syncBackup);
  }, [setEpisodeProgress]);
  const saveProgress = useCallback((entry) => {
    if (!entry || entry.id == null || !Number.isFinite(Number(entry.episode)) || Number(entry.episode) <= 0) {
      return;
    }
    const animeKey = String(entry.id);
    const epKey = String(Number(entry.episode));
    const position = Math.max(0, Number(entry.position) || 0);
    const duration = Math.max(0, Number(entry.duration) || 0);
    const now = Number.isFinite(Number(entry.timestamp)) ? Number(entry.timestamp) : Date.now();
    const completed = isEpisodeCompleted({ position, duration, ended: entry.ended });

    persistTitle(entry.id);
    setEpisodeProgress((prev) => {
      const map = prev && typeof prev === "object" && !Array.isArray(prev) ? prev : {};
      const prevAnime = map[animeKey] && typeof map[animeKey] === "object" ? map[animeKey] : {};
      const prevEp = prevAnime[epKey];
      // Avoid overwriting a real saved timestamp with 0 during early unmount/reload.
      if (
        !completed &&
        !entry.reset &&
        position < MIN_RESUME_SECONDS &&
        prevEp &&
        prevEp.position >= MIN_RESUME_SECONDS
      ) {
        return map;
      }
      const nextStatus =
        completed || (prevEp?.status === "watched" && !entry.reset)
          ? "watched"
          : position >= MIN_RESUME_SECONDS
            ? "watching"
            : prevEp?.status || "watching";
      const nextEntry = {
        position: Math.floor(position * 10) / 10,
        duration: duration || prevEp?.duration || 0,
        status: nextStatus,
        updatedAt: now,
        ...(entry.audio ? { audio: entry.audio } : prevEp?.audio ? { audio: prevEp.audio } : {}),
        ...(entry.source ? { source: entry.source } : prevEp?.source ? { source: prevEp.source } : {}),
      };
      const nextMap = { ...map, [animeKey]: { ...prevAnime, [epKey]: nextEntry } };
      const keys = Object.keys(nextMap);
      if (keys.length > MAX_TRACKED_ANIME) {
        delete nextMap[keys[0]];
      }
      return nextMap;
    });
    setHistory((h) => {
      const prevMatch = h.find(
        (x) => String(x.id) === animeKey && Number(x.episode) === Number(entry.episode),
      );
      if (
        !completed &&
        !entry.reset &&
        position < MIN_RESUME_SECONDS &&
        prevMatch &&
        Number(prevMatch.position) >= MIN_RESUME_SECONDS
      ) {
        return h;
      }
      const nextHistoryEntry = {
        ...entry,
        position: Math.floor(position * 10) / 10,
        duration: duration || prevMatch?.duration || 0,
        timestamp: now,
        status: completed ? "watched" : "watching",
        ended: !!completed,
      };
      return [nextHistoryEntry, ...h.filter((x) => x.id !== entry.id)].slice(0, 100);
    });
  }, [setHistory, setEpisodeProgress]);
  const setEpisodeWatched = useCallback((animeId, episodeNumber, watched = true, meta = {}) => {
    const epNum = Number(episodeNumber);
    if (animeId == null || !Number.isFinite(epNum) || epNum <= 0) return;
    const animeKey = String(animeId);
    const epKey = String(epNum);
    const now = Date.now();
    persistTitle(animeId);
    setEpisodeProgress((prev) => {
      const map = prev && typeof prev === "object" && !Array.isArray(prev) ? prev : {};
      const prevAnime = map[animeKey] && typeof map[animeKey] === "object" ? { ...map[animeKey] } : {};
      if (!watched) {
        delete prevAnime[epKey];
        const nextMap = { ...map };
        if (Object.keys(prevAnime).length === 0) delete nextMap[animeKey];
        else nextMap[animeKey] = prevAnime;
        return nextMap;
      }
      const prevEp = prevAnime[epKey];
      const duration = Number(meta.duration) || prevEp?.duration || 0;
      prevAnime[epKey] = {
        position: duration > 0 ? duration : prevEp?.position || 0,
        duration,
        status: "watched",
        updatedAt: now,
        manual: true,
        ...(meta.audio ? { audio: meta.audio } : prevEp?.audio ? { audio: prevEp.audio } : {}),
        ...(meta.source ? { source: meta.source } : prevEp?.source ? { source: prevEp.source } : {}),
      };
      return { ...map, [animeKey]: prevAnime };
    });
    if (watched) {
      setHistory((h) => {
        const prevMatch = h.find(
          (x) => String(x.id) === animeKey && Number(x.episode) === epNum,
        );
        const duration = Number(meta.duration) || prevMatch?.duration || 0;
        const entry = {
          id: animeId,
          episode: epNum,
          position: duration > 0 ? duration : prevMatch?.position || 0,
          duration,
          timestamp: now,
          status: "watched",
          ended: true,
          source: meta.source || prevMatch?.source || "external",
          ...(meta.audio ? { audio: meta.audio } : prevMatch?.audio ? { audio: prevMatch.audio } : {}),
        };
        return [entry, ...h.filter((x) => String(x.id) !== animeKey)].slice(0, 100);
      });
    } else {
      setHistory((h) =>
        h.map((x) =>
          String(x.id) === animeKey && Number(x.episode) === epNum
            ? { ...x, position: 0, status: "unwatched", ended: false }
            : x,
        ),
      );
    }
  }, [setEpisodeProgress, setHistory]);
  const title = useCallback((a) =>
    a?.title?.[language === "JP" ? "romaji" : "english"] || "Unknown title", [language]);
  const contextValue = useMemo(() => ({
    language, setLanguage, watchlist, setWatchlist, history, setHistory,
    episodeProgress, setEpisodeProgress, setEpisodeWatched,
    recent, setRecent, theme, setTheme, applyThemeCode, unlockedThemes: unlockedList, pearlPalette, openPearlPalette,
    notify, toggleWatchlist,
    saveProgress, title,
  }), [language, setLanguage, watchlist, setWatchlist, history, setHistory,
    episodeProgress, setEpisodeProgress, setEpisodeWatched,
    recent, setRecent, theme, setTheme, applyThemeCode, unlockedList, pearlPalette, openPearlPalette,
    notify, toggleWatchlist, saveProgress, title]);
  return (
    <Context.Provider
      value={contextValue}
    >
      {children}
      {theme === "pearl" && paletteOpen && (
        <PearlPalette value={pearlPalette} onChange={choosePearlPalette}
          onClose={closePearlPalette} />
      )}
      {toast && (
        <div className="toast" role="status">
          <span>✓</span>
          {toast}
        </div>
      )}
    </Context.Provider>
  );
}
export const useApp = () => useContext(Context);
