import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { VolumeX } from "lucide-react";
import { useLocal, useApp } from "./store";
import { useResource, NetworkState } from "./services/live";
import { Modal } from "./components";
import HostedPlayer from "./HostedPlayer";
import EpisodeControls from "./EpisodeControls";
import { togglePlayerFullscreen } from "./playerFullscreen";
import SmoothSelect from "./SmoothSelect";
import { getEpisodeResumePosition, MIN_RESUME_SECONDS } from "./watchProgress";

const EXTERNAL_PLAYER_ORIGINS = new Set([
  "https://filesforever.link",
  "https://desidubanime.p2pplay.pro",
  "https://player.abyssplayer.com",
  "https://play.abyssplayer.com",
  "https://abyssplayer.com",
  "https://vidmoly.org",
  "https://ani.pm",
  "https://megaplay.buzz",
  "https://vidlink.pro",
  "https://vidnest.fun",
  "https://ravok.buzz",
  "https://embed.vidrift.net",
  "https://embed.vidrift.in",
  "https://player.videasy.org",
  "https://zokoanime.video",
  "https://geo.dailymotion.com",
  "https://ok.ru",
  "https://rumble.com",
  "https://odysee.com",
  "https://play.d.tube",
  "https://play.streamplay.co.in",
]);

const getOrigin = (value) => {
  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
};

const audioLabel = (value) =>
  value === "hi"
    ? "Hindi DUB"
    : value === "dub"
      ? "English DUB"
      : value.toUpperCase();

export default function DirectEpisode({
  anime,
  episode,
  onNext,
  onPrevious,
  fullscreenRef,
  controllerRef: externalControllerRef,
  initialPlayback,
}) {
  const { saveProgress, history, episodeProgress } = useApp();
  const historyEntry = history.find((h) => String(h.id) === String(anime.id));
  const savedResume = getEpisodeResumePosition({
    episodeProgress,
    historyEntry,
    animeId: anime.id,
    episodeNumber: episode.number,
  });
  const languages = episode.media.availableLanguages || ["sub"];
  const [params, setParams] = useSearchParams();
  const [preferred, setPreferred] = useLocal("audio-version", "sub");
  const requested = params.get("audio") || initialPlayback?.audio || preferred;
  const language = ["sub", "dub", "hi"].includes(requested) ? requested : "sub";
  const available = languages.includes(language);
  const [selectedServer, setServer] = useState(null);
  const [preferredServers, setPreferredServers] = useLocal("preferred-server", {});
  const manualPick = useRef(new Set());
  const [autoNext] = useLocal("auto-next", true);
  const frame = useRef(null),
    readyServer = useRef(null),
    subTried = useRef(new Set()),
    lastSaved = useRef(0),
    ended = useRef(false);
  const fallbackUsed = useRef(new Set());
  const [fallbackNotice, setFallbackNotice] = useState(null);
  const [backupsExhausted, setBackupsExhausted] = useState(false);
  const [allowExternalAds, setAllowExternalAds] = useState(true);
  const [unavailableModal, setUnavailableModal] = useState(null);
  const serverKey = `${anime.id}-${episode.number}-${language}`;
  const embedded =
    selectedServer?.key === serverKey ? selectedServer.url : null;
  const embeddedOrigin = embedded ? getOrigin(embedded) : "";
  const supportsAdMode = !!embedded && EXTERNAL_PLAYER_ORIGINS.has(embeddedOrigin);
  const initialResumePos =
    initialPlayback?.position !== undefined && initialPlayback?.position !== null
      ? initialPlayback.position
      : savedResume;
  const controller = useRef(null),
    switching = useRef(
      initialResumePos >= MIN_RESUME_SECONDS || (initialPlayback?.position > 0)
        ? { position: initialResumePos, playing: !!initialPlayback?.playing }
        : null,
    ),
    latestPlayback = useRef(switching.current);
  useImperativeHandle(
    externalControllerRef,
    () => ({
      snapshot: () => {
        if (embedded && embeddedOrigin === "https://ani.pm") {
          return {
            position: switching.current?.position || 0,
            duration: switching.current?.duration || 0,
            playing: !!switching.current?.playing,
            audio: language,
          };
        }
        const snap = controller.current?.snapshot?.() || {};
        return {
          position: snap.position || 0,
          duration: snap.duration || 0,
          playing: !!snap.playing,
          audio: language,
        };
      },
      seekTo: (seconds) => {
        const target = Math.max(0, Number(seconds) || 0);
        if (embedded && embeddedOrigin === "https://ani.pm") {
          frame.current?.contentWindow?.postMessage(
            { ns: "anipm.player", v: 1, cmd: "seek", args: { time: target } },
            "https://ani.pm",
          );
          switching.current = { ...(switching.current || {}), position: target };
          return true;
        }
        if (controller.current?.seekTo) {
          return controller.current.seekTo(target);
        }
        switching.current = { ...(switching.current || {}), position: target };
        return false;
      },
    }),
    [embedded, embeddedOrigin, language],
  );
  const streamQuery = new URLSearchParams({ language });
  if (anime.anilistId) streamQuery.set("anilistId", String(anime.anilistId));
  if (anime.title?.english)
    streamQuery.set("title", String(anime.title.english).slice(0, 140));
  if (anime.title?.romaji)
    streamQuery.set("romaji", String(anime.title.romaji).slice(0, 140));
  if (anime.type) streamQuery.set("type", String(anime.type).slice(0, 20));
  if (anime.country) streamQuery.set("country", String(anime.country).slice(0, 4));
  if (anime.year) streamQuery.set("year", String(anime.year));
  const live = useResource(
    available
      ? `/stream/${anime.id}/${episode.number}?${streamQuery.toString()}`
      : null,
    { refreshOnFocus: false },
  );
  const fallback = useCallback(
    (advance = false) => {
      const server = live.data?.media?.servers?.find(
        (s) => !subTried.current.has(`${serverKey}:${s.url}`),
      );
      if (advance && !server) {
        setBackupsExhausted(true);
        return;
      }
      if (
        !["sub", "hi", "dub"].includes(language) ||
        !server ||
        (embedded && !advance) ||
        (language !== "sub" && !advance && fallbackUsed.current.has(serverKey))
      )
        return;
      subTried.current.add(`${serverKey}:${server.url}`);
      if (language !== "sub") fallbackUsed.current.add(serverKey);
      switching.current = controller.current?.snapshot() || switching.current;
      setBackupsExhausted(false);
      setServer({ key: serverKey, url: server.url });
      setFallbackNotice({ key: serverKey, name: server.name });
    },
    [language, live.data, embedded, serverKey],
  );
  useEffect(() => {
    if (
      !live.loading &&
      !live.error &&
      live.data &&
      !live.data.media?.sources?.length
    )
      fallback();
  }, [live.loading, live.error, live.data, fallback]);
  useEffect(() => {
    if (live.loading || live.error || !live.data?.media) return;
    if (manualPick.current.has(serverKey) || selectedServer?.key === serverKey) return;
    const savedName = preferredServers?.[language];
    if (!savedName) return;
    if (savedName === "native") {
      if (live.data.media.sources?.length) {
        manualPick.current.add(serverKey);
        setServer(null);
      }
      return;
    }
    const match = (live.data.media.servers || []).find(
      (s) => s.name?.toLowerCase() === savedName.toLowerCase(),
    );
    if (match) {
      manualPick.current.add(serverKey);
      fallbackUsed.current.add(serverKey);
      setFallbackNotice(null);
      setServer({ key: serverKey, url: match.url });
    }
  }, [live.loading, live.error, live.data, preferredServers, language, serverKey, selectedServer?.key]);
  const selectServer = (url) => {
    setBackupsExhausted(false);
    manualPick.current.add(serverKey);
    fallbackUsed.current.add(serverKey);
    if (url !== "native") subTried.current.add(`${serverKey}:${url}`);
    setFallbackNotice(null);
    setServer(url === "native" ? null : { key: serverKey, url });
    const chosenName =
      url === "native"
        ? "native"
        : (live.data?.media?.servers || []).find((s) => s.url === url)?.name;
    if (chosenName) {
      setPreferredServers((prev) => ({
        ...(prev && typeof prev === "object" && !Array.isArray(prev) ? prev : {}),
        [language]: chosenName,
      }));
    }
  };
  useEffect(() => {
    if (!embedded || embeddedOrigin !== "https://ani.pm") return;
    let resumed = false;
    const timer =
      readyServer.current === embedded
        ? null
        : window.setTimeout(() => fallback(true), 15000);
    const receive = (event) => {
      if (
        event.origin !== "https://ani.pm" ||
        event.source !== frame.current?.contentWindow ||
        event.data?.ns !== "anipm.player" ||
        event.data?.v !== 1
      )
        return;
      const { event: name, data } = event.data;
      if (["ready", "playing", "timeupdate", "ended", "error"].includes(name)) {
        readyServer.current = embedded;
        window.clearTimeout(timer);
      }
      if (name === "ready" && !resumed && switching.current?.position > 0) {
        resumed = true;
        frame.current?.contentWindow?.postMessage(
          {
            ns: "anipm.player",
            v: 1,
            cmd: "seek",
            args: { time: switching.current.position },
          },
          "https://ani.pm",
        );
      }
      if (name === "error") fallback(true);
      if (
        name === "timeupdate" &&
        Number.isFinite(data?.currentTime) &&
        Number.isFinite(data?.duration) &&
        data.duration > 0
      ) {
        const snap = {
          position: Math.max(0, data.currentTime),
          duration: data.duration,
          playing: !data.paused,
        };
        switching.current = snap;
        latestPlayback.current = snap;
        if (Date.now() - lastSaved.current > 5000) {
          lastSaved.current = Date.now();
          saveProgress({
            id: anime.id,
            episode: episode.number,
            position: data.currentTime,
            duration: data.duration,
            timestamp: Date.now(),
            source: "external",
            audio: language,
          });
        }
      }
      if (name === "ended" && !ended.current) {
        ended.current = true;
        const dur =
          Number.isFinite(data?.duration) && data.duration > 0
            ? data.duration
            : latestPlayback.current?.duration || 0;
        saveProgress({
          id: anime.id,
          episode: episode.number,
          position: dur,
          duration: dur,
          timestamp: Date.now(),
          ended: true,
          source: "external",
          audio: language,
        });
        if (autoNext && onNext) onNext();
      }
    };
    window.addEventListener("message", receive);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("message", receive);
    };
  }, [
    embedded,
    embeddedOrigin,
    fallback,
    anime.id,
    episode.number,
    language,
    autoNext,
    onNext,
    saveProgress,
  ]);
  const choose = (lang) => {
    if (!languages.includes(lang)) {
      setUnavailableModal(lang);
      return;
    }
    setUnavailableModal(null);
    switching.current = controller.current?.snapshot() || latestPlayback.current || switching.current || null;
    setPreferred(lang);
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        next.set("audio", lang);
        return next;
      },
      { replace: true },
    );
  };
  const unavailableCopy = (lang) => {
    if (lang === "hi") {
      return `Hindi dub isn't released or available for Episode ${episode.number} of this anime yet. This is not an issue with SoraiX or our server.`;
    }
    if (lang === "dub") {
      return `English dub isn't released or available for Episode ${episode.number} of this anime yet. This is not an issue with SoraiX or our server.`;
    }
    return `Subtitled audio isn't listed for Episode ${episode.number} of this anime yet. This is not an issue with SoraiX or our server.`;
  };
  return (
    <>
      <div className="stream-toolbar">
        <div>
          <span className="eyebrow">SORAIX PLAYER</span>
          <strong>Episode {episode.number}</strong>
        </div>
        <div className="audio-options" role="group" aria-label="Audio version">
          {["sub", "dub", "hi"].map((lang) => {
            const isAvailable = languages.includes(lang);
            return (
              <button
                key={lang}
                type="button"
                className={[
                  language === lang ? "active" : "",
                  !isAvailable ? "unavailable" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-pressed={language === lang}
                aria-disabled={!isAvailable}
                title={
                  isAvailable
                    ? audioLabel(lang)
                    : `${audioLabel(lang)} not available — click for details`
                }
                onClick={() => choose(lang)}
              >
                {audioLabel(lang)}
              </button>
            );
          })}
        </div>
      </div>
      {available && live.loading && !live.data?.media && (
        <div className="stream-toolbar server-toolbar" role="status">
          <small>Loading {audioLabel(language)} servers…</small>
        </div>
      )}
      {!!live.data?.media && (
        <div className="stream-toolbar server-toolbar">
          <div className="server-toolbar-head">
            <label className="server-select-label">
              Server{" "}
              <SmoothSelect
                ariaLabel={language === "sub" ? "SUB server" : "Dub server"}
                value={embedded || "native"}
                onChange={(val) => selectServer(val)}
                options={[
                  {
                    value: "native",
                    disabled: !live.data.media.sources?.length,
                    label: `SoraiX native player${!live.data.media.sources?.length ? " (unavailable)" : ""}`,
                  },
                  ...(live.data.media.servers || []).map((s) => ({
                    value: s.url,
                    label: `${s.name} · external player`,
                  })),
                ]}
              />
            </label>
            <small role="status">
              {live.data.media.servers?.length
                ? `${audioLabel(language)} · ${(live.data.media.sources?.length ? 1 : 0) + live.data.media.servers.length} server${(live.data.media.sources?.length ? 1 : 0) + live.data.media.servers.length === 1 ? "" : "s"}`
                : "Native source only"}
            </small>
          </div>
        </div>
      )}
      {fallbackNotice?.key === serverKey && embedded && (
        <p className="stream-credit" role="status">
          Playback could not load. Switched to {fallbackNotice.name} for{" "}
          {audioLabel(language)}.
        </p>
      )}
      {embedded &&
      live.data?.media?.servers?.some((s) => s.url === embedded) ? (
        <div className="external-player-shell">
          <EpisodeControls onPrevious={onPrevious} onNext={onNext} />
          <button
            className="external-fullscreen-button"
            onClick={() => togglePlayerFullscreen(fullscreenRef?.current)}
          >
            Fullscreen external player
          </button>
          {supportsAdMode && (
            <div className="stream-toolbar">
              <label>
                <input
                  type="checkbox"
                  checked={allowExternalAds}
                  onChange={(e) => setAllowExternalAds(e.target.checked)}
                />{" "}
                Allow external-player ads and pop-ups
              </label>
              <button onClick={() => selectServer("native")}>
                Use SoraiX native player
              </button>
            </div>
          )}
          <iframe
            ref={frame}
            key={`${embedded}-${allowExternalAds}`}
            title={
              language === "sub" ? "SUB episode player" : "Dub episode player"
            }
            src={embedded}
            loading="eager"
            onLoad={() => {
              if (embeddedOrigin !== "https://ani.pm") return;
              const send = (cmd, args = {}) =>
                frame.current?.contentWindow?.postMessage(
                  { ns: "anipm.player", v: 1, cmd, args },
                  "https://ani.pm",
                );
              send("hello");
              if (switching.current?.position > 0)
                send("seek", { time: switching.current.position });
            }}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media; accelerometer; gyroscope"
            allowFullScreen
            referrerPolicy="origin"
            sandbox={
              allowExternalAds
                ? undefined
                : "allow-scripts allow-same-origin allow-forms allow-presentation"
            }
            style={{ width: "100%", aspectRatio: "16 / 9", border: 0 }}
          />
          {live.data.media.servers.length > 1 && (
            <button
              className="button secondary small next-server-button"
              onClick={() => {
                fallbackUsed.current.delete(serverKey);
                if (embedded) subTried.current.add(`${serverKey}:${embedded}`);
                fallback(true);
              }}
              disabled={
                !live.data.media.servers.some(
                  (s) =>
                    s.url !== embedded &&
                    !subTried.current.has(`${serverKey}:${s.url}`),
                )
              }
            >
              {language === "sub" ? "Try next SUB server" : "Try next server"}
            </button>
          )}
          {backupsExhausted && (
            <p className="stream-credit" role="status">
              {language === "sub"
                ? "Available SUB backups could not load. Try again later or choose a server manually."
                : "Available backup servers could not load. Try again later or choose a server manually."}
            </p>
          )}
          <p className="stream-credit">
            {(language === "dub" || language === "hi") &&
              "For multi-audio servers, select your audio track in the external player's audio menu. "}
            {supportsAdMode && allowExternalAds
              ? "Ads and pop-ups from this external player are allowed so the player runs without sandbox restrictions. If its AdBlock message remains, allow ads for the player in your browser or extension and reload it."
              : "This external player may require ads or reject sandbox protection."}{" "}
            {embeddedOrigin === "https://ani.pm"
              ? " Ani.pm supports progress saving and auto-next on SoraiX. External provider advertising may change."
              : " External playback progress is not saved by SoraiX."}
            {["sub", "dub"].includes(language) &&
              " For subtitles, use this external player's CC menu. SoraiX subtitle files and sync controls are available in the native player."}
          </p>
        </div>
      ) : !available ? (
        <div className="stream-loading audio-unavailable" role="status">
          <div>
            <h3>{audioLabel(language)} is not available</h3>
            <p>{unavailableCopy(language)}</p>
            {languages.map((lang) => (
              <button
                className="button primary small"
                key={lang}
                onClick={() => choose(lang)}
              >
                Watch {audioLabel(lang)}
              </button>
            ))}
          </div>
        </div>
      ) : live.loading || !live.data || live.error ? (
        <div className="stream-loading">
          <NetworkState resource={live} />
        </div>
      ) : !live.data.media.sources?.length ? (
        <div className="stream-loading" role="status">
          Direct playback is unavailable.{" "}
          <button onClick={live.retry}>Retry</button>
        </div>
      ) : (
        <HostedPlayer
          key={`${episode.key}-${language}-${live.data.resolvedAt}`}
          controllerRef={controller}
          initialPlayback={switching.current || initialPlayback}
          fullscreenRef={fullscreenRef}
          anime={anime}
          episode={{
            ...episode,
            media: { ...live.data.media, audio: language },
          }}
          onNext={onNext}
          onPrevious={onPrevious}
          onPlaybackFailure={fallback}
          onRetry={() => {
            switching.current = controller.current?.snapshot() || null;
            live.retry();
          }}
        />
      )}
      {unavailableModal && (
        <Modal
          label={`${audioLabel(unavailableModal)} not available`}
          className="dub-unavailable-modal"
          close={() => setUnavailableModal(null)}
        >
          <div className="dub-modal-icon" aria-hidden="true">
            <VolumeX size={26} />
          </div>
          <span className="eyebrow">AUDIO AVAILABILITY</span>
          <h2>{audioLabel(unavailableModal)} not available</h2>
          <p>{unavailableCopy(unavailableModal)}</p>
          <div className="dub-modal-actions">
            {languages.map((lang) => (
              <button
                key={lang}
                type="button"
                className={lang === language ? "button primary" : "button secondary"}
                onClick={() => {
                  setUnavailableModal(null);
                  if (lang !== language) choose(lang);
                }}
              >
                {lang === language ? `Continue with ${audioLabel(lang)}` : `Watch ${audioLabel(lang)}`}
              </button>
            ))}
            <button
              type="button"
              className="button secondary"
              onClick={() => setUnavailableModal(null)}
            >
              Close
            </button>
          </div>
        </Modal>
      )}
      <p className="stream-credit">
        {available
          ? `${audioLabel(language)} · Source: ${live.data?.provider || "Loading"}`
          : "Audio availability varies by episode"}{" "}
        · Playback stays on SoraiX
      </p>
    </>
  );
}
