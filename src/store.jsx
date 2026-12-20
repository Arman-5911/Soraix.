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
      v = v.filter((h) => ["hosted", "direct", "youtube"].includes(h?.source));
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
  const saveProgress = useCallback((entry) => {
    persistTitle(entry.id);
    setHistory((h) =>
      [entry, ...h.filter((x) => x.id !== entry.id)].slice(0, 100),
    );
  }, [setHistory]);
  const title = useCallback((a) =>
    a?.title?.[language === "JP" ? "romaji" : "english"] || "Unknown title", [language]);
  const contextValue = useMemo(() => ({
    language, setLanguage, watchlist, setWatchlist, history, setHistory,
    recent, setRecent, theme, setTheme, applyThemeCode, unlockedThemes: unlockedList, pearlPalette, openPearlPalette,
    notify, toggleWatchlist,
    saveProgress, title,
  }), [language, setLanguage, watchlist, setWatchlist, history, setHistory,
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
