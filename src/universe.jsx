import Brand from "./Brand";
import React, {
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useLocal, useApp } from "./store";
import { getAnimeDetails } from "./services/catalog";
import { useResource, NetworkState, useSavedTitles } from "./services/live";
import "./universe.css";
import ThemePicker from "./ThemePicker";
import GlassWidgets from "./GlassWidgets";
import ChapterNarration from "./ChapterNarration";
import { READ_LISTEN_ENABLED } from "./features";
import { useUniverse, modeBrand, ModeSwitcher } from "./contentMode";
import SmoothSelect from "./SmoothSelect";
import BackupControls from "./BackupControls";
const label = (s) => s[0].toUpperCase() + s.slice(1);
const fallbackPoster = "/fallback.svg";
function CoverImage({ src, ...props }) {
  const handleError = (event) => {
    const image = event.currentTarget;
    const current = image.getAttribute("src") || "";
    // MangaDex's resized cover can be missing while the original still exists.
    if (/^https:\/\/uploads\.mangadex\.org\/covers\/[^/]+\/[^/]+\.256\.jpg$/.test(current)) {
      image.src = current.slice(0, -8);
    } else if (current !== fallbackPoster) {
      image.src = fallbackPoster;
    }
  };
  return <img {...props} src={src || fallbackPoster} onError={handleError} />;
}
export function MediaLink({ item, children, ...props }) {
  const { setMode } = useUniverse();
  return (
    <Link
      {...props}
      to={
        item.mode === "anime"
          ? `/anime/${item.slug}`
          : `/media/${item.anilistId}`
      }
      onClick={() => setMode(item.mode)}
    >
      {children}
    </Link>
  );
}
function Cards({ items = [] }) {
  return (
    <div className="universe-grid">
      {items.map((a) => (
        <MediaLink item={a} key={a.anilistId} className="universe-card">
          <div>
            <CoverImage src={a.poster} alt="" loading="lazy" />
            <span>{label(a.mode)}</span>
          </div>
          <h3>{a.title.english}</h3>
          <p>
            {a.score ? `★ ${a.score} · ` : ""}
            {a.year || "TBA"} ·{" "}
            {a.mode === "donghua"
              ? `${a.totalEpisodes || "?"} episodes`
              : `${a.chapters || "?"} chapters`}
          </p>
        </MediaLink>
      ))}
    </div>
  );
}
export function UniverseHeader() {
  const { mode } = useUniverse();
  return (
    <header className="universe-header">
      <Brand mode={mode} />
      <ModeSwitcher />
      <ThemePicker />
      <nav>
        <NavLink to="/" end>
          Discover
        </NavLink>
        <NavLink to="/search">Search {label(mode)}</NavLink>
        <NavLink to="/watchlist">
          {mode === "donghua" ? "Watchlist" : "My Library"}
        </NavLink>
        <NavLink to="/history">History</NavLink>
      </nav>
    </header>
  );
}
export function ReadingHistory({ full = false }) {
  const { history, mode } = useUniverse();
  const rows = history
    .filter((h) => h.item.mode === mode)
    .slice(0, full ? 200 : 6);
  return (
    <section className="universe-section">
      <h2>{full ? "Reading history" : "Continue Reading"}</h2>
      {!rows.length ? (
        <p>Your reading progress will appear here.</p>
      ) : (
        <div className="reading-history">
          {rows.map((h) => (
            <Link
              key={h.item.anilistId}
              to={`/read/${h.item.anilistId}/${h.chapter.id}?language=${h.language || "en"}`}
            >
              <CoverImage src={h.item.poster} alt="" />
              <div>
                <strong>{h.item.title.english}</strong>
                <p>
                  {h.chapter.title} · Page {h.page + 1} / {h.total}
                </p>
                <progress value={h.page + 1} max={h.total} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
export function UniverseLibrary() {
  const { library, mode } = useUniverse();
  return (
    <div className="page universe">
      <div className="section-head">
        <h1>My {label(mode)} Library</h1>
        <BackupControls />
      </div>
      <Cards items={library.filter((a) => a.mode === mode)} />
      {!library.some((a) => a.mode === mode) && (
        <p>Save a title from its detail page to begin your collection.</p>
      )}
    </div>
  );
}
export function DonghuaHistory() {
  const { history } = useApp();
  useSavedTitles(history.map((h) => h.id));
  const entries = history
    .map((h) => ({ ...h, item: getAnimeDetails(h.id) }))
    .filter((h) => h.item?.country === "CN");
  return (
    <section className="page universe">
      <h2>Continue Watching Donghua</h2>
      {entries.length ? (
        <div className="reading-history">
          {entries.map((h) => (
            <Link key={h.id} to={`/watch/${h.item.slug}?ep=${h.episode}`}>
              <CoverImage src={h.item.poster} alt="" />
              <div>
                <strong>{h.item.title.english}</strong>
                <p>
                  Episode {h.episode} · {Math.floor(h.position / 60)} minutes
                  watched
                </p>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <p>Your Donghua viewing progress will appear here.</p>
      )}
    </section>
  );
}
export function UniverseHome() {
  const { mode, library } = useUniverse();
  const live = useResource(`/universe?mode=${mode}&sort=trending`);
  const popular = useResource(`/universe?mode=${mode}&sort=popular`);
  const seed = library.find((item) => item.mode === mode);
  const recommended = useResource(
    seed ? `/universe/${seed.anilistId}` : `/universe?mode=${mode}&sort=rated`,
  );
  const top = live.data?.items[0];
  return (
    <div className="page universe" key={mode}>
      <GlassWidgets />
      {!live.data ? (
        <NetworkState resource={live} />
      ) : (
        <>
          <section
            className="universe-hero"
            style={{
              backgroundImage: `linear-gradient(90deg,#100e1bf2,#100e1b55),url("${top?.banner || top?.poster}")`,
            }}
          >
            <span className="eyebrow">YOUR {mode.toUpperCase()} UNIVERSE</span>
            <h1>{top?.title.english || `Discover ${label(mode)}`}</h1>
            <p>{top?.description.slice(0, 240)}</p>
            {top && (
              <MediaLink className="button primary" item={top}>
                {mode === "donghua" ? "Explore episodes" : "Explore chapters"} →
              </MediaLink>
            )}
          </section>
          {mode !== "donghua" ? (
            <>
              <ReadingHistory />
              <ReadyToRead mode={mode} />
            </>
          ) : (
            <DonghuaHistory />
          )}
          <section className="universe-section">
            <div className="section-head">
              <h2>Trending {label(mode)}</h2>
              <Link to="/search">Explore all →</Link>
            </div>
            <Cards items={live.data.items.slice(0, 12)} />
          </section>
          <section className="universe-section">
            <h2>Popular in {label(mode)}</h2>
            {popular.data ? (
              <Cards items={popular.data.items.slice(0, 12)} />
            ) : (
              <NetworkState resource={popular} />
            )}
          </section>
          <section className="universe-section">
            <h2>
              {seed
                ? `Because you saved ${seed.title.english}`
                : `Recommended ${label(mode)}`}
            </h2>
            {recommended.data ? (
              <Cards
                items={(
                  recommended.data.recommendations ||
                  recommended.data.items ||
                  []
                )
                  .filter((a) => a.mode === mode)
                  .slice(0, 12)}
              />
            ) : (
              <NetworkState resource={recommended} />
            )}
          </section>
        </>
      )}
    </div>
  );
}
export function ReadyToRead({ mode }) {
  const live = useResource(
    `/universe?mode=${mode}&source=chapters&sort=popular`,
    { refreshOnFocus: false },
  );
  return (
    <section className="universe-section">
      <div className="section-head">
        <div>
          <h2>Reading catalogue</h2>
          <p>
            Browse the chapter source directly. Open any title for its available
            chapters.
          </p>
        </div>
        <Link to="/search">Browse all titles ?</Link>
      </div>
      {live.data ? (
        <>
          <Cards items={live.data.items.slice(0, 12)} />
          <p>
            {live.data.pageInfo?.total?.toLocaleString()} source titles ?
            Chapter coverage varies by title and language.
          </p>
        </>
      ) : (
        <NetworkState resource={live} />
      )}
    </section>
  );
}
export function UniverseBrowse() {
  const { mode } = useUniverse();
  const [params, setParams] = useSearchParams();
  const [sortVal, setSortVal] = useState(params.get("sort") || "trending");
  const [genreVal, setGenreVal] = useState(params.get("genre") || "");
  const [statusVal, setStatusVal] = useState(params.get("status") || "");
  useEffect(() => {
    setSortVal(params.get("sort") || "trending");
    setGenreVal(params.get("genre") || "");
    setStatusVal(params.get("status") || "");
  }, [params]);
  const live = useResource(
    `/universe?mode=${mode}&${params}&source=${mode === "donghua" ? "metadata" : "chapters"}`,
  );
  const page = Number(params.get("page")) || 1;
  return (
    <div className="page universe">
      <h1>Explore {label(mode)}</h1>
      <form
        className="universe-filters"
        key={mode + params.toString()}
        onSubmit={(e) => {
          e.preventDefault();
          setParams(new URLSearchParams(new FormData(e.currentTarget)));
        }}
      >
        <input
          name="q"
          defaultValue={params.get("q") || ""}
          placeholder={`Search ${label(mode)}…`}
          aria-label={`Search ${mode}`}
        />
        <SmoothSelect
          name="sort"
          ariaLabel="Sort"
          value={sortVal}
          onChange={setSortVal}
          options={[
            { value: "trending", label: "Trending" },
            { value: "popular", label: "Most popular" },
            { value: "rated", label: "Top rated" },
            { value: "new", label: "Newest" },
          ]}
        />
        <SmoothSelect
          name="genre"
          ariaLabel="Genre"
          value={genreVal}
          onChange={setGenreVal}
          options={[
            "",
            "Action",
            "Adventure",
            "Comedy",
            "Drama",
            "Fantasy",
            "Romance",
            "Sci-Fi",
            "Slice of Life",
          ].map((g) => ({ value: g, label: g || "All genres" }))}
        />
        <SmoothSelect
          name="status"
          ariaLabel="Status"
          value={statusVal}
          onChange={setStatusVal}
          options={[
            { value: "", label: "All statuses" },
            { value: "RELEASING", label: "Ongoing" },
            { value: "FINISHED", label: "Completed" },
            { value: "NOT_YET_RELEASED", label: "Upcoming" },
          ]}
        />
        <button className="button primary">Apply filters</button>
      </form>
      {live.data ? (
        <>
          <Cards items={live.data.items} />
          {!live.data.items.length && (
            <p>No matching titles. Try another search.</p>
          )}
          <div className="library-pagination">
            <button
              disabled={page <= 1}
              onClick={() =>
                setParams((p) => {
                  p.set("page", String(page - 1));
                  return p;
                })
              }
            >
              Previous
            </button>
            <span>Page {page}</span>
            <button
              disabled={!live.data.pageInfo.hasNextPage}
              onClick={() =>
                setParams((p) => {
                  p.set("page", String(page + 1));
                  return p;
                })
              }
            >
              Next
            </button>
          </div>
        </>
      ) : (
        <NetworkState resource={live} />
      )}
    </div>
  );
}
export function RelatedMedia({ id }) {
  const live = useResource(id ? `/universe/${id}` : null);
  return live.data?.related?.length ? (
    <section className="universe-section">
      <h2>Connected stories & adaptations</h2>
      <Cards items={live.data.related} />
    </section>
  ) : null;
}
export function UniverseDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const listenQuery =
    READ_LISTEN_ENABLED && params.get("listen") === "1" ? "&listen=1" : "";
  const live = useResource(`/universe/${id}`);
  const { setMode, library, toggle, history } = useUniverse();
  const [language, setLanguage] = useState("en");
  const [source, setSource] = useState("auto");
  const item = live.data?.item;
  const books = useResource(
    item && item.mode !== "donghua" && item.mode !== "anime"
      ? `/chapters/${id}?language=${language}&source=${source}`
      : null,
  );
  useEffect(() => {
    if (item) {
      setMode(item.mode);
      document.title = `${modeBrand(item.mode)} | ${item.title.english}`;
    }
  }, [item]);
  if (!item)
    return (
      <div className="page">
        <NetworkState resource={live} />
      </div>
    );
  const progress = history.find((h) => h.item.anilistId === item.anilistId);
  return (
    <div className="page universe">
      <section className="book-detail">
        <CoverImage src={item.poster} alt={item.title.english} />
        <div>
          <span className="eyebrow">
            {label(item.mode)} · {item.year} · {item.status}
          </span>
          <h1>{item.title.english}</h1>
          <p>{item.description}</p>
          <p>{item.genres.join(" · ")}</p>
          {["anime", "donghua"].includes(item.mode) ? (
            <>
              <button className="button secondary" onClick={() => toggle(item)}>
                {library.some((a) => a.anilistId === item.anilistId)
                  ? "Remove from library"
                  : "Save to library"}
              </button>
              <Link className="button primary" to={`/watch/${item.slug}`}>
                Watch episodes
              </Link>
            </>
          ) : (
            <>
              <button className="button secondary" onClick={() => toggle(item)}>
                {library.some((a) => a.anilistId === item.anilistId)
                  ? "Remove from library"
                  : "Save to library"}
              </button>
              {progress && (
                <Link
                  className="button primary"
                  to={`/read/${id}/${progress.chapter.id}?language=${progress.language || "en"}${listenQuery}`}
                >
                  Continue Reading
                </Link>
              )}
              {!!books.data?.chapters.length && (
                <Link
                  className="button primary"
                  to={`/read/${id}/${books.data.chapters[0].id}?language=${language}&source=${books.data.source || "mangadex"}${listenQuery}`}
                >
                  Read now
                </Link>
              )}
              {books.loading && <p role="status">Finding chapter sources…</p>}
            </>
          )}
        </div>
      </section>
      {!["anime", "donghua"].includes(item.mode) && (
        <section className="universe-section">
          <h2>Chapters</h2>
          <label>
            Reading source{" "}
            <SmoothSelect
              ariaLabel="Reading source"
              value={source}
              onChange={(val) => setSource(val)}
              options={[
                { value: "auto", label: "Auto · combine available chapters" },
                { value: "demonicscans", label: "DemonicScans · English" },
                { value: "weebcentral", label: "WeebCentral · English" },
                { value: "mangapill", label: "MangaPill · English" },
                { value: "flamecomics", label: "Flame Comics · English" },
                { value: "mangadex", label: "MangaDex" },
                { value: "atsumaru", label: "Atsumaru · English" },
              ]}
            />
          </label>
          {books.data?.sources && (
            <p>
              {(() => {
                const labels = {
                  mangadex: "MangaDex",
                  weebcentral: "WeebCentral",
                  demonicscans: "DemonicScans",
                  mangapill: "MangaPill",
                  flamecomics: "Flame Comics",
                  atsumaru: "Atsumaru",
                };
                const working = books.data.sources.filter(
                  (s) => s.status === "available" && s.count > 0,
                );
                const visible =
                  source === "auto" && working.length
                    ? working
                    : books.data.sources;
                return visible
                  .map(
                    (s) =>
                      `${labels[s.id] || s.id}: ${s.status === "unavailable" ? "temporarily unavailable" : s.count + " chapters"}`,
                  )
                  .join(" · ");
              })()}
            </p>
          )}
          {books.data?.provider && (
            <p>
              Source: {books.data.provider} · {books.data.chapters.length}{" "}
              in-site chapters
            </p>
          )}
          <SmoothSelect
            ariaLabel="Chapter language"
            value={language}
            onChange={(val) => setLanguage(val)}
            options={[
              { value: "en", label: "English" },
              { value: "hi", label: "Hindi" },
              { value: "ja", label: "Japanese" },
              { value: "ko", label: "Korean" },
              { value: "zh", label: "Chinese" },
              { value: "es", label: "Spanish" },
              { value: "fr", label: "French" },
            ]}
          />
          {!books.data ? (
            <NetworkState resource={books} />
          ) : books.data.chapters.length ? (
            <div className="chapter-list">
              {books.data.chapters.map((c) => (
                <Link
                  key={c.id}
                  to={`/read/${id}/${c.id}?language=${language}&source=${books.data.source || "mangadex"}${listenQuery}`}
                >
                  {c.title}
                  <span>Read →</span>
                </Link>
              ))}
            </div>
          ) : (
            <p>
              No readable chapters are available from the connected provider in
              this language. You can still save this title to your library.
              {books.data?.availableLanguages?.length
                ? ` Source languages: ${books.data.availableLanguages.join(", ")}.`
                : ""}
            </p>
          )}
          {books.data?.truncated && (
            <p>
              This source has more than 10,000 chapter uploads. The earliest
              available chapters are shown.
            </p>
          )}
        </section>
      )}
      <section className="universe-section">
        <h2>Connected stories & adaptations</h2>
        <Cards items={live.data.related} />
      </section>
      <section className="universe-section">
        <h2>You may also like</h2>
        <Cards
          items={live.data.recommendations.filter((a) => a.mode === item.mode)}
        />
      </section>
    </div>
  );
}
export function Reader() {
  const { id, chapterId } = useParams();
  const [params] = useSearchParams();
  return (
    <ReaderSession
      key={`${id}-${chapterId}-${params.get("listen") === "1"}`}
      id={id}
      chapterId={chapterId}
    />
  );
}
function ReaderSession({ id, chapterId }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const language = params.get("language") || "en";
  const source = params.get("source") || "auto";
  const { history, record, setMode } = useUniverse();
  const chapters = useResource(
    `/chapters/${id}?language=${language}&source=${source}`,
  );
  const entry = chapters.data?.chapters.find(
    (c) =>
      c.id === chapterId || c.alternatives?.some((a) => a.id === chapterId),
  );
  const chapter =
    entry?.id === chapterId
      ? entry
      : entry?.alternatives?.find((a) => a.id === chapterId);
  const [failedPages, setFailedPages] = useState(false);
  const [imageRevision, setImageRevision] = useState(0);
  const live = useResource(chapter ? `/pages/${chapterId}` : null, {
    refreshOnFocus: false,
  });
  const [layout, setLayout] = useLocal("reader-layout", "vertical");
  const [direction, setDirection] = useLocal("reader-direction", "ltr");
  const [width, setWidth] = useLocal("reader-width", 850);
  const [pageScale, setPageScale] = useLocal("reader-page-scale", "fit");
  const listenEntry = READ_LISTEN_ENABLED && params.get("listen") === "1";
  const listenQuery = listenEntry ? "&listen=1" : "";
  const titleUrl = `/media/${id}${listenEntry ? "?listen=1" : ""}`;
  const [listen, setListen] = useState(listenEntry);
  const saved = history.find(
    (h) => String(h.item.anilistId) === id && h.chapter.id === chapterId,
  );
  const [page, setPage] = useState(saved?.page || 0);
  const pages = live.data?.pages || [];
  const restored = useRef(false);
  const readerRef = useRef(null);
  const hideTimer = useRef(null);
  const [immersive, setImmersive] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [fullscreenFallback, setFullscreenFallback] = useState(false);
  const showControls = () => {
    setControlsVisible(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControlsVisible(false), 3500);
  };
  const exitImmersive = async () => {
    if (document.fullscreenElement === readerRef.current) {
      try { await document.exitFullscreen(); } catch { /* Browser may already have exited. */ }
    }
    setImmersive(false);
    setFullscreenFallback(false);
    setControlsVisible(true);
    clearTimeout(hideTimer.current);
  };
  const enterImmersive = async () => {
    setImmersive(true);
    showControls();
    try {
      if (!readerRef.current?.requestFullscreen) throw new Error("Fullscreen unavailable");
      await readerRef.current.requestFullscreen();
    } catch {
      setFullscreenFallback(true);
    }
  };
  useEffect(() => {
    if (!fullscreenFallback) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [fullscreenFallback]);
  useEffect(() => {
    const onFullscreenChange = () => {
      if (document.fullscreenElement !== readerRef.current && !fullscreenFallback) {
        setImmersive(false);
        setControlsVisible(true);
        clearTimeout(hideTimer.current);
      }
    };
    const onEscape = (event) => {
      if (event.key === "Escape" && fullscreenFallback) exitImmersive();
      else if (immersive && event.key === "Tab") showControls();
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onEscape);
    };
  }, [fullscreenFallback, immersive]);
  useEffect(() => () => {
    clearTimeout(hideTimer.current);
    if (document.fullscreenElement === readerRef.current) document.exitFullscreen().catch(() => {});
  }, []);
  const effective = ["vertical", "single", "double"].includes(layout)
    ? layout
    : "vertical";
  const current = Math.min(page, Math.max(0, pages.length - 1));
  const preloadedRef = useRef(new Set());
  useEffect(() => {
    preloadedRef.current.clear();
  }, [chapterId, imageRevision]);
  useEffect(() => {
    if (!pages.length) return;
    const upcoming = pages.slice(current + 1, current + 5);
    for (const url of upcoming) {
      if (!url || preloadedRef.current.has(url)) continue;
      preloadedRef.current.add(url);
      const img = new Image();
      img.decoding = "async";
      img.src = url;
    }
  }, [current, pages]);
  const progressPct = pages.length
    ? Math.min(100, Math.round(((current + 1) / pages.length) * 100))
    : 0;
  const index =
    chapters.data?.chapters.findIndex((c) => c.id === entry?.id) ?? -1;
  const goChapter = (delta) => {
    const c = chapters.data?.chapters[index + delta];
    if (c)
      navigate(
        `/read/${id}/${c.id}?language=${language}&source=${source}${listenQuery}`,
      );
  };
  useEffect(() => {
    if (chapters.data) setMode(chapters.data.item.mode);
  }, [chapters.data?.item.mode]);
  useEffect(() => {
    if (pages.length && chapter)
      record(chapters.data.item, chapter, current, pages.length, language);
  }, [current, pages.length, chapterId]);
  useEffect(() => {
    if (!pages.length || effective !== "vertical") return;
    const nodes = [...document.querySelectorAll("[data-reader-page]")];
    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) setPage(Number(visible[0].target.dataset.readerPage));
      },
      { rootMargin: "-10% 0px -45% 0px", threshold: 0 },
    );
    const ready = nodes.slice(0, current + 1).map((image) =>
      image.complete
        ? Promise.resolve()
        : new Promise((resolve) => {
            image.addEventListener("load", resolve, { once: true });
            image.addEventListener("error", resolve, { once: true });
          }),
    );
    Promise.all(ready).then(() => {
      if (cancelled) return;
      if (!restored.current) {
        nodes[current]?.scrollIntoView();
        restored.current = true;
      }
      nodes.forEach((n) => observer.observe(n));
    });
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [pages.length, effective]);
  useEffect(() => {
    const key = (e) => {
      if (/INPUT|SELECT|BUTTON|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const delta =
          (e.key === "ArrowRight" ? 1 : -1) *
          (direction === "rtl" ? -1 : 1) *
          (effective === "double" ? 2 : 1);
        if (effective === "vertical") {
          document
            .querySelector(
              `[data-reader-page="${Math.max(0, Math.min(pages.length - 1, current + delta))}"]`,
            )
            ?.scrollIntoView();
        }
        setPage((p) => Math.max(0, Math.min(pages.length - 1, p + delta)));
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [pages.length, direction, effective, current]);
  return (
    <div ref={readerRef} className={`reader${immersive ? " reader-immersive" : ""}${fullscreenFallback ? " reader-fullwindow" : ""}${immersive && !controlsVisible ? " reader-controls-hidden" : ""}`}>
      <div className="reader-toolbar" inert={immersive && !controlsVisible ? true : undefined}>
        <Link to={titleUrl}>← Title</Link>
        <strong>{chapter?.title || "Reader"}</strong>
        <button type="button" className="reader-fullscreen-button" aria-label={immersive ? "Exit reader fullscreen" : "Enter reader fullscreen"} aria-pressed={immersive} onClick={immersive ? exitImmersive : enterImmersive}>
          {immersive ? "Exit full screen" : "Full screen"}
        </button>
        <button type="button" className="reader-scale-button" aria-label={pageScale === "fill" ? "Fit reader page" : "Fill reader page"} aria-pressed={pageScale === "fill"} title="Fill widens pages without cropping or excessive upscaling" onClick={() => setPageScale(pageScale === "fill" ? "fit" : "fill")}>
          {pageScale === "fill" ? "Fit page" : "Fill page"}
        </button>
        <span>{chapter?.provider || chapters.data?.provider || source}</span>
        {listenEntry && (
          <button aria-pressed={listen} onClick={() => setListen(!listen)}>
            Read &amp; Listen
          </button>
        )}
        <button
          onClick={() => {
            setFailedPages(false);
            setImageRevision((v) => v + 1);
            live.retry();
          }}
        >
          Reload pages
        </button>
        {!!entry?.alternatives?.length && (
          <SmoothSelect
            ariaLabel="Chapter source"
            value={chapterId}
            onChange={(val) =>
              navigate(
                `/read/${id}/${val}?language=${language}&source=auto${listenQuery}`,
              )
            }
            options={[entry, ...entry.alternatives].map((c) => ({
              value: c.id,
              label: c.provider || c.source,
            }))}
          />
        )}
        <SmoothSelect
          ariaLabel="Reading layout"
          value={effective}
          onChange={(val) => {
            restored.current = false;
            setLayout(val);
          }}
          options={[
            { value: "vertical", label: "Vertical scroll" },
            { value: "single", label: "Single page" },
            { value: "double", label: "Double page" },
          ]}
        />
        <SmoothSelect
          ariaLabel="Reading direction"
          value={direction}
          onChange={(val) => setDirection(val)}
          options={[
            { value: "ltr", label: "Left to right" },
            { value: "rtl", label: "Right to left" },
          ]}
        />
        <label>
          Width{" "}
          <input
            aria-label="Reader width"
            type="range"
            min="400"
            max="1500"
            value={width}
            onChange={(e) => setWidth(Number(e.target.value))}
          />
        </label>
        <SmoothSelect
          ariaLabel="Select chapter"
          align="right"
          value={entry?.id || chapterId}
          onChange={(val) =>
            navigate(
              `/read/${id}/${val}?language=${language}&source=${source}${listenQuery}`,
            )
          }
          options={(chapters.data?.chapters || []).map((c) => ({
            value: c.id,
            label: c.title,
          }))}
        />
      </div>
      {pages.length > 0 && (
        <div
          className="reader-progress"
          role="progressbar"
          aria-label="Chapter reading progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPct}
        >
          <div className="reader-progress-track">
            <span className="reader-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <span className="reader-progress-label">
            Page {current + 1} / {pages.length} · {progressPct}%
          </span>
        </div>
      )}
      {listenEntry && listen && pages.length > 0 && (
        <ChapterNarration
          chapterId={chapterId}
          pages={pages}
          current={current}
          onPage={(number) => {
            setLayout("single");
            setPage(number);
          }}
        />
      )}
      {(failedPages || live.error) && (
        <p className="empty" role="status">
          Some pages could not load. Reload pages
          {entry?.alternatives?.length
            ? " or choose another Chapter source above."
            : "."}{" "}
          <Link to={titleUrl}>See all reading sources</Link>
        </p>
      )}
      {!chapters.data ? (
        <NetworkState resource={chapters} />
      ) : !chapter ? (
        <p className="empty">
          This chapter is not available in the selected language.
        </p>
      ) : !live.data ? (
        <NetworkState resource={live} />
      ) : !pages.length ? (
        <p className="empty">
          This chapter has no in-site pages available. Choose another chapter.
        </p>
      ) : (
        <>
          <div
            className={`reader-pages ${effective}${pageScale === "fill" ? " reader-pages-fill" : ""}`}
            style={{ maxWidth: pageScale === "fill" ? "min(100%, 1200px)" : width, direction }}
            onClick={() => { if (immersive) controlsVisible ? setControlsVisible(false) : showControls(); }}
          >
            {(effective === "vertical"
              ? pages
              : pages.slice(current, current + (effective === "double" ? 2 : 1))
            ).map((url, i) => {
              const number = effective === "vertical" ? i : current + i;
              return (
                <img
                  key={`${url}-${imageRevision}`}
                  data-reader-page={number}
                  src={url}
                  alt={`Page ${number + 1}`}
                  loading={number <= current + 1 ? "eager" : "lazy"}
                  onLoad={(e) => e.currentTarget.style.setProperty("--reader-source-width", `${e.currentTarget.naturalWidth}px`)}
                  onError={(e) => {
                    setFailedPages(true);
                    e.currentTarget.alt = `Page ${number + 1} could not load. Reload chapter to retry.`;
                  }}
                />
              );
            })}
          </div>
          <div className="reader-bottom" inert={immersive && !controlsVisible ? true : undefined}>
            <button disabled={index <= 0} onClick={() => goChapter(-1)}>
              Previous chapter
            </button>
            <button
              disabled={!current}
              onClick={() => {
                const n = Math.max(
                  0,
                  current - (effective === "double" ? 2 : 1),
                );
                setPage(n);
                document
                  .querySelector(`[data-reader-page="${n}"]`)
                  ?.scrollIntoView();
              }}
            >
              Previous page
            </button>
            <span>
              {current + 1} / {pages.length}
            </span>
            <button
              disabled={current >= pages.length - 1}
              onClick={() => {
                const n = Math.min(
                  pages.length - 1,
                  current + (effective === "double" ? 2 : 1),
                );
                setPage(n);
                document
                  .querySelector(`[data-reader-page="${n}"]`)
                  ?.scrollIntoView();
              }}
            >
              Next page
            </button>
            <button
              disabled={index >= chapters.data.chapters.length - 1}
              onClick={() => goChapter(1)}
            >
              Next chapter
            </button>
          </div>
          {immersive && !controlsVisible && <button type="button" className="reader-reveal" onClick={showControls} aria-label="Show reader controls">Show controls</button>}
        </>
      )}
    </div>
  );
}
