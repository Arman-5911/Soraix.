import React, { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  Play,
  Plus,
  Check,
  CheckCircle2,
  RotateCcw,
  Grid2X2,
  List,
  Search,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
} from "lucide-react";
import { useApp } from "../store";
import {
  useAnime,
  useResource,
  NetworkState,
  Freshness,
} from "../services/live";
import { IconButton, Section } from "../components";
import Discussion from "../Discussion";
import DirectEpisode from "../DirectEpisode";
import HostedPlayer from "../HostedPlayer";
import {
  formatTimestamp,
  parseTimeParam,
  getEpisodeStatus,
  getEpisodeResumePosition,
  resolveResumeTarget,
} from "../watchProgress";
import { exitPlayerFullscreen } from "../playerFullscreen";
import usePlayerControls from "../usePlayerControls";

export default function Watch() {
  const { slug } = useParams();
  const live = useAnime(slug);
  const a = live.data?.anime;
  const media = useResource(a ? "/media/" + a.id : null);
  if (!a) return <NetworkState resource={live} />;
  return <WatchSession key={a.id} a={a} live={live} media={media} />;
}
function WatchSession({ a, live, media }) {
  const {
    title,
    watchlist,
    toggleWatchlist,
    history,
    episodeProgress,
    setEpisodeWatched,
    notify,
  } = useApp();
  const fullscreenRef = useRef(null);
  useEffect(() => {
    const target = fullscreenRef.current;
    const escape = (event) => {
      if (
        event.key === "Escape" &&
        target?.classList.contains("player-expanded")
      )
        exitPlayerFullscreen(target);
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("keydown", escape);
      exitPlayerFullscreen(target);
    };
  }, []);
  const [nextPlayback, setNextPlayback] = useState(null);
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(""),
    [grid, setGrid] = useState(true),
    [lights, setLights] = useState(false),
    [trailer, setTrailer] = useState(false),
    [page, setPage] = useState(0);
  const episodes = (media.data?.episodes || []).map((item) => ({
    key: String(item.number),
    number: item.number,
    title: item.title,
    media: item,
  }));
  const [resumeBannerDismissed, setResumeBannerDismissed] = useState(false);
  const autoResumedRef = useRef(null);
  const historyEntry = history.find((h) => String(h.id) === String(a.id)) || null;
  const playerControllerRef = useRef(null);
  const requested = params.get("ep") || params.get("episode");
  const requestedTime = parseTimeParam(params.get("t"));
  if (!requested && episodes.length > 0 && !autoResumedRef.current) {
    const target = resolveResumeTarget({
      episodes,
      historyEntry,
      episodeProgress,
      animeId: a.id,
    });
    autoResumedRef.current = target?.episode
      ? {
          key: target.episode.key,
          number: target.episode.number,
          position: target.position,
          duration: target.duration,
          resumed: target.resumed,
          advanced: target.advanced,
          audio: target.audio,
        }
      : { key: episodes[0].key, position: 0, resumed: false, advanced: false, audio: null };
  }
  const selected = requested
    ? episodes.find((e) => e.key === requested)
    : episodes.find((e) => e.key === autoResumedRef.current?.key) || episodes[0];
  const selectedIndex = episodes.findIndex((e) => e.key === selected?.key);
  const controlsHidden = usePlayerControls(fullscreenRef, selected?.key);
  const selectedStatus = selected?.number
    ? getEpisodeStatus(episodeProgress, a.id, selected.number, historyEntry)
    : { status: "unwatched", position: 0, duration: 0, percent: 0, audio: null };
  const watchedCount = episodes.reduce(
    (count, e) =>
      count +
      (e.number && getEpisodeStatus(episodeProgress, a.id, e.number, historyEntry).status === "watched"
        ? 1
        : 0),
    0,
  );
  const showResumeBanner =
    !resumeBannerDismissed &&
    !requested &&
    !nextPlayback &&
    autoResumedRef.current &&
    selected?.key === autoResumedRef.current.key &&
    (autoResumedRef.current.resumed || autoResumedRef.current.advanced);
  useEffect(() => {
    if (!query && selectedIndex >= 0) setPage(Math.floor(selectedIndex / 60));
  }, [requested, selectedIndex]);
  const filtered = episodes.filter(
    (e) =>
      !query ||
      String(e.number || "").includes(query) ||
      e.title.toLowerCase().includes(query.toLowerCase()),
  );
  const lastPage = Math.max(0, Math.ceil(filtered.length / 60) - 1);
  const activePage = Math.min(page, lastPage);
  const choose = (entry, continuePlayback = false, startAt = null) => {
    if (!entry) return;
    setResumeBannerDismissed(true);
    const savedPos =
      startAt !== null
        ? startAt
        : entry.number
          ? getEpisodeResumePosition({
              episodeProgress,
              historyEntry,
              animeId: a.id,
              episodeNumber: entry.number,
            })
          : 0;
    setNextPlayback(
      startAt !== null
        ? { episode: entry.key, position: startAt, playing: true }
        : savedPos > 0
          ? { episode: entry.key, position: savedPos, playing: continuePlayback }
          : continuePlayback
            ? { episode: entry.key, position: 0, playing: true }
            : null,
    );
    const nextParams = {
      ...(params.get("audio") ? { audio: params.get("audio") } : {}),
      ...(entry.number ? { ep: String(entry.number) } : { episode: entry.key }),
      ...(startAt !== null && startAt > 0 ? { t: String(Math.floor(startAt)) } : {}),
    };
    setParams(nextParams);
    setTrailer(false);
  };
  const resolvedInitialPlayback = selected
    ? nextPlayback?.episode === selected.key
      ? nextPlayback
      : requestedTime !== null
        ? { episode: selected.key, position: requestedTime, playing: false }
        : !requested && autoResumedRef.current?.key === selected.key
          ? {
              episode: selected.key,
              position: autoResumedRef.current.position || 0,
              playing: false,
              ...(autoResumedRef.current.audio ? { audio: autoResumedRef.current.audio } : {}),
            }
          : selectedStatus.status === "watching" && selectedStatus.position > 0
            ? {
                episode: selected.key,
                position: selectedStatus.position,
                playing: false,
                ...(selectedStatus.audio ? { audio: selectedStatus.audio } : {}),
              }
            : null
    : null;
  const toggleCurrentWatched = () => {
    if (!selected?.number) return;
    const markWatched = selectedStatus.status !== "watched";
    setEpisodeWatched(a.id, selected.number, markWatched, {
      duration: playerControllerRef.current?.snapshot?.()?.duration || selectedStatus.duration || 0,
      audio: params.get("audio") || selectedStatus.audio || null,
      source: ["direct", "audio"].includes(selected?.media?.provider) ? "direct" : "hosted",
    });
    notify(
      markWatched
        ? `Episode ${selected.number} marked watched`
        : `Episode ${selected.number} marked unwatched`,
    );
  };
  useEffect(() => {
    document.body.classList.toggle("theater-mode", lights);
    return () => document.body.classList.remove("theater-mode");
  }, [lights]);
  const Player = ["direct", "audio"].includes(selected?.media?.provider)
    ? DirectEpisode
    : HostedPlayer;
  return (
    <div className={"page watch-page " + (lights ? "lights-off" : "")}>
      <div className="breadcrumb">
        <Link to="/">Home</Link> /{" "}
        <Link to={"/anime/" + a.slug}>{title(a)}</Link> / Watch
      </div>
      <div className="watch-title">
        <div>
          <span className="eyebrow">THE STORY CONTINUES</span>
          <h1>{title(a)}</h1>
          <p>
            {selected?.title || "Episode availability"} <span>·</span> Full
            episode availability
          </p>
        </div>
        <button
          className="button secondary small"
          onClick={() => toggleWatchlist(a.id)}
        >
          {watchlist.includes(a.id) ? <Check size={16} /> : <Plus size={16} />}{" "}
          Watchlist
        </button>
      </div>
      <Freshness resource={live} />
      {live.error && <NetworkState resource={live} compact />}
      <div className="watch-layout">
        <div className="player-column">
          <div className="watch-player-session" ref={fullscreenRef}>
            {controlsHidden && <button type="button" className="player-controls-wake" aria-label="Show player controls" />}
            <button
              className="exit-player-fullscreen"
              onClick={() => exitPlayerFullscreen(fullscreenRef.current)}
            >
              Exit fullscreen
            </button>
            {media.loading || media.error ? (
              <NetworkState resource={media} />
            ) : selected?.media ? (
              <Player
                key={selected.key}
                controllerRef={playerControllerRef}
                fullscreenRef={fullscreenRef}
                initialPlayback={resolvedInitialPlayback}
                anime={a}
                episode={selected}
                onPrevious={
                  episodes[selectedIndex - 1]?.media
                    ? () => choose(episodes[selectedIndex - 1], true)
                    : null
                }
                onNext={
                  episodes[selectedIndex + 1]?.media
                    ? () => choose(episodes[selectedIndex + 1], true)
                    : null
                }
              />
            ) : (
              <div
                className="official-screen"
                style={{
                  backgroundImage: `linear-gradient(0deg,#0b0b10f5,#0b0b10b0),url("${a.banner || a.poster}")`,
                }}
              >
                {trailer && a.trailer ? (
                  <iframe
                    className="official-trailer"
                    src={`https://www.youtube-nocookie.com/embed/${a.trailer.id}?autoplay=1`}
                    title={title(a) + " — Official trailer"}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                ) : (
                  <div className="official-screen-copy">
                    <span className="official-play-icon">
                      <Play size={27} />
                    </span>
                    <span className="eyebrow">IN-SITE PLAYBACK</span>
                    <h2>No in-site episode source available yet</h2>
                    <p>
                      This title is in the catalogue, but its full episodes are
                      not currently available on SoraiX.
                    </p>
                    <Link className="button primary" to="/watchable">
                      Browse playable episodes
                    </Link>
                    {a.trailer && (
                      <button
                        className="button secondary small"
                        onClick={() => setTrailer(true)}
                      >
                        <Play size={14} /> Watch official trailer
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="player-options">
            <button onClick={() => setLights(!lights)}>
              <Lightbulb size={16} /> Lights {lights ? "on" : "off"}
            </button>
            {trailer && (
              <button onClick={() => setTrailer(false)}>
                Back to episodes
              </button>
            )}
          </div>
          {requested && !selected && (
            <div className="availability-note">
              This episode is not listed by the available providers. Choose an
              episode from the list.
            </div>
          )}
          {showResumeBanner && (
            <div className="resume-banner" role="status">
              <div className="resume-banner-copy">
                <Play size={14} fill="currentColor" />
                <span>
                  {autoResumedRef.current.resumed
                    ? `Resumed EP ${selected.number} at ${formatTimestamp(autoResumedRef.current.position)}`
                    : `Continuing with EP ${selected.number} after your last finished episode`}
                </span>
              </div>
              <div className="resume-banner-actions">
                {autoResumedRef.current.resumed && (
                  <button
                    type="button"
                    className="resume-banner-btn"
                    onClick={() => {
                      playerControllerRef.current?.seekTo?.(0);
                      setResumeBannerDismissed(true);
                    }}
                  >
                    <RotateCcw size={13} /> Start from 0:00
                  </button>
                )}
                <button
                  type="button"
                  className="resume-banner-dismiss"
                  aria-label="Dismiss resume notice"
                  onClick={() => setResumeBannerDismissed(true)}
                >
                  ×
                </button>
              </div>
            </div>
          )}
          <div className="server-panel">
            <div>
              <span className="server-status" />
              <div>
                <strong>
                  {selected?.media
                    ? "Full episode playback on SoraiX"
                    : "Episode source unavailable"}
                </strong>
                <small>
                  {selected?.media
                    ? "Playback position & watched episodes are saved automatically in this browser."
                    : "Browse Watch on SoraiX for available full episodes."}
                </small>
              </div>
            </div>
            {selected?.number && (
              <button
                type="button"
                className={
                  "ep-watched-toggle " +
                  (selectedStatus.status === "watched" ? "is-watched" : "")
                }
                aria-pressed={selectedStatus.status === "watched"}
                onClick={toggleCurrentWatched}
              >
                {selectedStatus.status === "watched" ? (
                  <>
                    <CheckCircle2 size={15} /> Watched
                  </>
                ) : (
                  <>
                    <Check size={15} /> Mark watched
                  </>
                )}
              </button>
            )}
          </div>
          {episodes.length > 1 && (
            <div className="episode-navigation">
              <button
                className="button secondary small"
                disabled={selectedIndex <= 0}
                onClick={() => choose(episodes[selectedIndex - 1])}
              >
                <ChevronLeft size={16} /> Previous episode
              </button>
              <span>
                {selected?.number ? "EP " + selected.number : "Select episode"}
              </span>
              <button
                className="button primary small"
                disabled={
                  selectedIndex < 0 || selectedIndex >= episodes.length - 1
                }
                onClick={() => choose(episodes[selectedIndex + 1])}
              >
                Next episode <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
        <aside className="episode-panel">
          <div className="section-head">
            <div>
              <h2>
                Episodes <span>{episodes.length}</span>
              </h2>
              {watchedCount > 0 && (
                <small className="ep-watched-summary">
                  {watchedCount} / {episodes.length} watched
                </small>
              )}
            </div>
            <IconButton
              label={grid ? "Show episode list" : "Show episode grid"}
              onClick={() => setGrid(!grid)}
            >
              {grid ? <List size={18} /> : <Grid2X2 size={18} />}
            </IconButton>
          </div>
          <div className="episode-search">
            <Search size={16} />
            <input
              placeholder="Episode number or title"
              aria-label="Search episode number"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </div>
          <div className={"episode-buttons " + (!grid ? "list" : "")}>
            {filtered.slice(activePage * 60, (activePage + 1) * 60).map((e) => {
              const epInfo = e.number
                ? getEpisodeStatus(episodeProgress, a.id, e.number, historyEntry)
                : { status: "unwatched", position: 0, duration: 0, percent: 0 };
              const isActive = selected?.key === e.key;
              const classes = [
                isActive ? "active" : "",
                epInfo.status === "watched" ? "is-watched" : "",
                epInfo.status === "watching" ? "is-watching" : "",
              ]
                .filter(Boolean)
                .join(" ");
              const tooltip =
                epInfo.status === "watched"
                  ? `${e.title} · Watched`
                  : epInfo.status === "watching"
                    ? `${e.title} · Watching (${formatTimestamp(epInfo.position)}${epInfo.duration ? ` / ${formatTimestamp(epInfo.duration)}` : ""})`
                    : e.title;
              return (
                <button
                  key={e.key}
                  title={tooltip}
                  className={classes}
                  aria-current={isActive ? "true" : undefined}
                  aria-label={tooltip}
                  onClick={() => choose(e)}
                >
                  {grid ? (
                    <>
                      <span>{e.number ? String(e.number).padStart(2, "0") : "↗"}</span>
                      {epInfo.status === "watched" && (
                        <i className="ep-state-icon" aria-hidden="true">
                          <Check size={9} strokeWidth={3} />
                        </i>
                      )}
                      {epInfo.status === "watching" && (
                        <i className="ep-state-dot" aria-hidden="true" />
                      )}
                    </>
                  ) : (
                    <>
                      <span className="ep-list-title">{e.title}</span>
                      {epInfo.status === "watched" ? (
                        <small className="ep-list-badge watched">
                          <Check size={11} strokeWidth={2.5} /> Watched
                        </small>
                      ) : epInfo.status === "watching" ? (
                        <small className="ep-list-badge watching">
                          {formatTimestamp(epInfo.position)}
                        </small>
                      ) : isActive ? (
                        <small className="ep-list-badge current">Current</small>
                      ) : null}
                    </>
                  )}
                  {epInfo.status === "watching" && epInfo.percent > 0 && (
                    <span
                      className="ep-progress-bar"
                      style={{ width: `${epInfo.percent}%` }}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
          {!filtered.length && (
            <p className="muted">
              {episodes.length
                ? "No matching episodes."
                : "No playable episodes are available for this title yet."}
            </p>
          )}
          {lastPage > 0 && (
            <div className="episode-pagination">
              <button
                disabled={activePage === 0}
                onClick={() => setPage((p) => p - 1)}
                aria-label="Previous episode page"
              >
                ←
              </button>
              <span>
                {activePage + 1} / {lastPage + 1}
              </span>
              <button
                disabled={activePage === lastPage}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next episode page"
              >
                →
              </button>
            </div>
          )}
          <div className="episode-legend" aria-label="Episode status legend">
            <span>
              <i className="swatch current" /> Current
            </span>
            <span>
              <i className="swatch watching" /> Watching
            </span>
            <span>
              <i className="swatch watched" /> Watched
            </span>
            <span>
              <i className="swatch unwatched" /> Unwatched
            </span>
          </div>
        </aside>
      </div>
      {a.nextAiringEpisode && (
        <div className="availability-note">
          Next broadcast: episode {a.nextAiringEpisode.episode} ·{" "}
          {new Date(a.nextAiringEpisode.airingAt * 1000).toLocaleString()}
        </div>
      )}
      <div className="watch-information">
        <h2>About the story</h2>
        <p>
          {a.description.slice(0, 500)}
          {a.description.length > 500 ? "…" : ""}
        </p>
        <Link to={"/anime/" + a.slug}>
          Full details <ChevronRight size={15} />
        </Link>
      </div>
      <Discussion key={a.id} animeId={a.id} />
      {!!a.recommendations?.length && (
        <Section
          name="Stay a little longer"
          subtitle="Another world is waiting."
          items={a.recommendations.slice(0, 6)}
        />
      )}
    </div>
  );
}
