import React, { createContext, useContext, useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useLocal, useApp, readStore } from "./store";
import { READ_LISTEN_ENABLED } from "./features";
import { ReadListenNotice } from "./ComingSoon";
import SmoothSelect from "./SmoothSelect";
import "./universe.css";
export const MODES = ["anime", "manga", "manhwa", "manhua", "donghua"];
const MODE_ICONS = {
  anime: "🎬",
  manga: "📖",
  manhwa: "📱",
  manhua: "🖌️",
  donghua: "🐉",
};
const MODE_KANJI = {
  anime: "空",
  manga: "画",
  manhwa: "韓",
  manhua: "華",
  donghua: "動",
  listen: "音",
};
const Context = createContext(null);
const label = (s) => s[0].toUpperCase() + s.slice(1);
export const modeBrand = (mode) => `SoraiX ${label(mode)}`;
export function UniverseProvider({ children }) {
  const [saved, setMode] = useLocal("content-mode", "anime");
  const [library, setLibrary] = useLocal("reading-library", []);
  const [history, setHistory] = useLocal("reading-history", []);
  const mode = MODES.includes(saved) ? saved : "anime";
  useEffect(() => {
    document.documentElement.dataset.contentMode = mode;
  }, [mode]);
  useEffect(() => {
    const syncBackup = () => {
      const nextLib = readStore("reading-library", []);
      const nextHist = readStore("reading-history", []);
      if (Array.isArray(nextLib)) setLibrary(nextLib);
      if (Array.isArray(nextHist)) setHistory(nextHist);
    };
    window.addEventListener("soraix:backup-imported", syncBackup);
    return () => window.removeEventListener("soraix:backup-imported", syncBackup);
  }, [setLibrary, setHistory]);
  const toggle = (item) =>
    setLibrary((old) =>
      old.some((a) => a.anilistId === item.anilistId)
        ? old.filter((a) => a.anilistId !== item.anilistId)
        : [{ ...item }, ...old],
    );
  const record = (item, chapter, page, total, language) =>
    setHistory((old) =>
      [
        { item, chapter, page, total, language, updatedAt: Date.now() },
        ...old.filter((a) => a.item.anilistId !== item.anilistId),
      ].slice(0, 200),
    );
  return (
    <Context.Provider
      value={{ mode, setMode, library, toggle, history, record }}
    >
      {children}
    </Context.Provider>
  );
}
export const useUniverse = () => useContext(Context);
export function ModeSwitcher() {
  const [notice, setNotice] = useState(false);
  const { mode, setMode } = useUniverse();
  const { theme } = useApp();
  const isNoir = theme === "soraix-dark";
  const navigate = useNavigate();
  const location = useLocation();
  const renderOption = (key, text) =>
    isNoir ? (
      <span className="smooth-select-mode-noir">
        <span className="smooth-select-kanji-badge" aria-hidden="true">{MODE_KANJI[key]}</span>
        <span>{text}</span>
      </span>
    ) : (
      `${MODE_ICONS[key] || "🎧"} ${text}`
    );
  return (
    <div className="mode-switcher">
      <SmoothSelect
        ariaLabel="Content mode"
        value={
          READ_LISTEN_ENABLED &&
          (location.pathname === "/read-listen" ||
            new URLSearchParams(location.search).get("listen") === "1")
            ? "listen"
            : mode
        }
        onChange={(next) => {
          if (next === "listen") {
            if (!READ_LISTEN_ENABLED) {
              setNotice(true);
              return;
            }
            navigate("/read-listen");
            return;
          }
          setMode(next);
          navigate("/");
        }}
        options={[
          ...MODES.map((m) => ({ value: m, label: renderOption(m, label(m)) })),
          {
            value: "listen",
            label: renderOption(
              "listen",
              `Read & Listen${!READ_LISTEN_ENABLED ? " · Soon" : ""}`,
            ),
          },
        ]}
      />
      {notice && <ReadListenNotice onClose={() => setNotice(false)} />}
    </div>
  );
}
