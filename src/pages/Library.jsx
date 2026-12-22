import React from "react";
import { Link, useLocation } from "react-router-dom";
import { Bookmark, History, Trash2, Play } from "lucide-react";
import { getAnimeDetails } from "../services/catalog";
import { useApp } from "../store";
import { AnimeCard, Empty, Poster } from "../components";
import { useSavedTitles, NetworkState } from "../services/live";
import BackupControls from "../BackupControls";
import { formatTimestamp, getAnimeProgressSummary } from "../watchProgress";

export default function Library() {
  const location = useLocation();
  const isHistory = location.pathname === "/history";
  const {
    watchlist,
    setWatchlist,
    history,
    setHistory,
    episodeProgress,
    title,
    notify,
  } = useApp();

  const ids = isHistory ? history.map((h) => h.id) : watchlist;
  const live = useSavedTitles(ids);

  const items = (isHistory ? history : watchlist).filter((x) =>
    getAnimeDetails(isHistory ? x.id : x),
  );

  return (
    <div className="page library-page">
      <div className="page-intro">
        <span className="eyebrow">YOUR OWN LITTLE UNIVERSE</span>
        <h1>{isHistory ? "The journey so far." : "Good stories, saved."}</h1>
        <p>
          {isHistory
            ? "Pick up right where your adventure paused."
            : "A little collection of worlds you want to get lost in."}
        </p>
      </div>
      <div className="library-tabs">
        <Link className={!isHistory ? "active" : ""} to="/watchlist">
          <Bookmark size={17} /> My watchlist <span>{watchlist.length}</span>
        </Link>
        <Link className={isHistory ? "active" : ""} to="/history">
          <History size={17} /> Watch history <span>{history.length}</span>
        </Link>
        {items.length > 0 && (
          <button
            onClick={() => {
              if (isHistory) setHistory([]);
              else setWatchlist([]);
              notify(isHistory ? "Watch history cleared" : "Watchlist cleared");
            }}
          >
            <Trash2 size={15} /> Clear {isHistory ? "history" : "watchlist"}
          </button>
        )}
      </div>
      <div className="local-note">
        <span>✦</span> Your collection is saved on this browser. No account
        needed.
        <BackupControls />
      </div>
      {(live.loading || live.error) && <NetworkState resource={live} compact />}
      {!items.length && !live.loading && !live.error ? (
        <Empty
          icon={isHistory ? History : Bookmark}
          title={
            isHistory
              ? "Every adventure starts somewhere."
              : "Your SoraiX Watchlist is empty."
          }
          text={
            isHistory
              ? "Start watching an episode and it will appear here."
              : "Find an anime and tap the plus to save it here."
          }
        >
          <Link className="button primary" to="/filter">
            Discover your next story
          </Link>
        </Empty>
      ) : isHistory ? (
        <div className="history-list">
          {items.map((h) => {
            const a = getAnimeDetails(h.id);
            const summary = getAnimeProgressSummary({
              episodeProgress,
              historyEntry: h,
              animeId: h.id,
              totalEpisodes: a.totalEpisodes || a.playableEpisodes || 0,
            });
            const resumeHref =
              summary.lastStatus === "watching" && summary.lastPosition > 0
                ? `/watch/${a.slug}?ep=${summary.lastEpisode}&t=${Math.floor(summary.lastPosition)}`
                : `/watch/${a.slug}`;
            const ctaLabel =
              summary.lastStatus === "watched"
                ? summary.hasNext
                  ? `Watch EP ${summary.resumeEpisode}`
                  : "Watch again"
                : `Resume ${formatTimestamp(summary.lastPosition)}`;
            const statusText =
              summary.lastStatus === "watched"
                ? `Episode ${h.episode} watched${summary.watchedCount > 1 ? ` · ${summary.watchedCount} ep done` : ""}`
                : `Episode ${h.episode} · ${formatTimestamp(summary.lastPosition)} watched · ${Math.max(0, Math.ceil((h.duration - h.position) / 60))} min left`;
            return (
              <article key={h.id}>
                <Link to={resumeHref}>
                  <Poster a={a} />
                </Link>
                <div>
                  <Link to={"/anime/" + a.slug}>
                    <h3>{title(a)}</h3>
                  </Link>
                  <p>
                    {statusText} · {new Date(h.timestamp).toLocaleDateString()}
                  </p>
                  <div className="progress">
                    <i
                      style={{
                        width: `${summary.percent}%`,
                      }}
                    />
                  </div>
                </div>
                <Link className="button primary small" to={resumeHref}>
                  <Play size={14} /> {ctaLabel}
                </Link>
                <button
                  className="icon-button"
                  aria-label={"Remove " + title(a) + " from history"}
                  onClick={() => {
                    setHistory((v) => v.filter((x) => x.id !== h.id));
                    notify("Removed from history");
                  }}
                >
                  <Trash2 size={18} />
                </button>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="anime-grid catalogue-grid">
          {items.map((id) => (
            <AnimeCard key={id} a={getAnimeDetails(id)} />
          ))}
        </div>
      )}
    </div>
  );
}
