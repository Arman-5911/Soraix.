import React, { useRef } from "react";
import { Download, Upload } from "lucide-react";
import { readStore, useApp } from "./store";
import { mergeEpisodeProgressMaps } from "./watchProgress";

const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const ALLOWED_AUDIO = new Set(["sub", "dub", "hi"]);

function mergeByKey(existing, incoming, getKey, limit = 500) {
  const map = new Map();
  for (const item of [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(incoming) ? incoming : [])]) {
    const key = getKey(item);
    if (key == null || key === "") continue;
    if (!map.has(String(key))) map.set(String(key), item);
  }
  return [...map.values()].slice(0, limit);
}

export default function BackupControls() {
  const fileRef = useRef(null);
  const {
    watchlist,
    setWatchlist,
    history,
    setHistory,
    episodeProgress,
    setEpisodeProgress,
    notify,
  } = useApp();

  const exportBackup = () => {
    try {
      const payload = {
        app: "soraix",
        version: 2,
        exportedAt: new Date().toISOString(),
        watchlist: Array.isArray(watchlist) ? watchlist : [],
        history: Array.isArray(history) ? history : [],
        episodeProgress: episodeProgress && typeof episodeProgress === "object" ? episodeProgress : {},
        readingLibrary: readStore("reading-library", []),
        readingHistory: readStore("reading-history", []),
        audioVersion: readStore("audio-version", "sub"),
        preferredServer: readStore("preferred-server", {}),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const day = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `soraix-backup-${day}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify("Backup exported");
    } catch {
      notify("Could not export backup");
    }
  };

  const importBackup = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      notify("Backup file is too large (max 2 MB)");
      return;
    }
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== "object" || parsed.app !== "soraix") {
        notify("Invalid backup file");
        return;
      }

      if (Array.isArray(parsed.watchlist)) {
        const cleanIds = parsed.watchlist.filter((x) => typeof x === "string" || typeof x === "number");
        setWatchlist((prev) => mergeByKey(prev, cleanIds, (x) => x, 1000));
      }

      if (Array.isArray(parsed.history)) {
        const cleanHistory = parsed.history.filter(
          (h) => h && (typeof h.id === "string" || typeof h.id === "number") && Number.isFinite(Number(h.episode)),
        );
        setHistory((prev) =>
          mergeByKey(cleanHistory, prev, (h) => h?.id, 100)
            .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)),
        );
      }

      if (parsed.episodeProgress && typeof parsed.episodeProgress === "object" && !Array.isArray(parsed.episodeProgress)) {
        setEpisodeProgress((prev) => mergeEpisodeProgressMaps(prev, parsed.episodeProgress));
      }

      if (Array.isArray(parsed.readingLibrary)) {
        const existingLib = readStore("reading-library", []);
        const cleanLib = parsed.readingLibrary.filter((item) => item && item.anilistId);
        const mergedLib = mergeByKey(cleanLib, existingLib, (item) => item?.anilistId, 500);
        try {
          localStorage.setItem("soraix-reading-library", JSON.stringify(mergedLib));
        } catch {}
      }

      if (Array.isArray(parsed.readingHistory)) {
        const existingHist = readStore("reading-history", []);
        const cleanHist = parsed.readingHistory.filter((entry) => entry && entry.item?.anilistId);
        const mergedHist = mergeByKey(cleanHist, existingHist, (entry) => entry?.item?.anilistId, 200)
          .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
        try {
          localStorage.setItem("soraix-reading-history", JSON.stringify(mergedHist));
        } catch {}
      }

      if (typeof parsed.audioVersion === "string" && ALLOWED_AUDIO.has(parsed.audioVersion)) {
        try {
          localStorage.setItem("soraix-audio-version", JSON.stringify(parsed.audioVersion));
        } catch {}
      }

      if (parsed.preferredServer && typeof parsed.preferredServer === "object" && !Array.isArray(parsed.preferredServer)) {
        const safeMap = {};
        for (const [k, v] of Object.entries(parsed.preferredServer)) {
          if (ALLOWED_AUDIO.has(k) && typeof v === "string" && v.length <= 80) safeMap[k] = v;
        }
        try {
          localStorage.setItem("soraix-preferred-server", JSON.stringify(safeMap));
        } catch {}
      }

      window.dispatchEvent(new Event("soraix:backup-imported"));
      notify("Library imported");
    } catch {
      notify("Invalid backup file");
    }
  };

  return (
    <div className="backup-controls" role="group" aria-label="Backup watchlist and history">
      <button type="button" className="button secondary small" onClick={exportBackup}>
        <Download size={14} /> Export backup
      </button>
      <button
        type="button"
        className="button secondary small"
        onClick={() => fileRef.current?.click()}
      >
        <Upload size={14} /> Import backup
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        onChange={importBackup}
        hidden
        aria-label="Import backup JSON file"
      />
    </div>
  );
}
