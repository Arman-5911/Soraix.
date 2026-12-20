import React, { lazy, Suspense, useEffect, useState } from "react";
import { Routes, Route, useLocation, Link } from "react-router-dom";
import { Header, Footer, Skeleton } from "./components";
import { getAnimeDetails } from "./services/catalog";
import { useAnime } from "./services/live";
import { READ_LISTEN_ENABLED } from "./features";
import ComingSoon from "./ComingSoon";
import { pageDescription } from "./pageMetadata";
import { useUniverse, modeBrand } from "./contentMode";
import { useDynamicFavicon } from "./useDynamicFavicon";
import { useApp } from "./store";
const UniverseHeader = lazy(() => import("./universe").then(m => ({ default: m.UniverseHeader })));
const DonghuaHistory = lazy(() => import("./universe").then(m => ({ default: m.DonghuaHistory })));
const UniverseHome = lazy(() => import("./universe").then(m => ({ default: m.UniverseHome })));
const UniverseBrowse = lazy(() => import("./universe").then(m => ({ default: m.UniverseBrowse })));
const UniverseDetail = lazy(() => import("./universe").then(m => ({ default: m.UniverseDetail })));
const UniverseLibrary = lazy(() => import("./universe").then(m => ({ default: m.UniverseLibrary })));
const ReadingHistory = lazy(() => import("./universe").then(m => ({ default: m.ReadingHistory })));
const Reader = lazy(() => import("./universe").then(m => ({ default: m.Reader })));
const Watchable = lazy(() => import("./pages/Watchable"));
const Home = lazy(() => import("./pages/Home"));
const Browse = lazy(() => import("./pages/Browse"));
const Detail = lazy(() => import("./pages/Detail"));
const Watch = lazy(() => import("./pages/Watch"));
const Library = lazy(() => import("./pages/Library"));
const Schedule = lazy(() => import("./pages/Schedule"));
const Info = lazy(() => import("./pages/Info"));
const ReadListen = lazy(() => import("./ReadListen"));
export default function App() {
  const { theme } = useApp();
  useDynamicFavicon(theme);
  const { mode } = useUniverse();
  const location = useLocation();
  const slug = /^\/(anime|watch)\//.test(location.pathname)
    ? location.pathname.split("/")[2]
    : null;
  const liveAnime = useAnime(slug);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true),
      off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  useEffect(() => {
    // Metadata refreshes and episode changes must not jump the page to the top.
    if (!location.pathname.startsWith("/read/")) window.scrollTo(0, 0);
  }, [location.pathname]);
  useEffect(() => {
    window.dispatchEvent(new Event("soraix:navigation"));
  }, [location.pathname, mode]);
  useEffect(() => {
    const overview = document.getElementById("site-overview");
    const slot = document.getElementById("overview-slot");
    if (overview && slot && overview.parentElement !== slot) slot.append(overview);
  }, []);
  useEffect(() => {
    let websiteSchema = document.querySelector("#website-schema");
    if (!websiteSchema) {
      websiteSchema = document.createElement("script");
      websiteSchema.id = "website-schema";
      websiteSchema.type = "application/ld+json";
      document.head.append(websiteSchema);
    }
    websiteSchema.textContent = JSON.stringify({
      "@context": "https://schema.org", "@graph": [
        { "@type": "WebSite", name: "SoraiX", url: window.location.origin + "/", description: pageDescription("/", "anime") },
        { "@type": "Organization", name: "SoraiX", url: window.location.origin + "/" },
      ],
    });
  }, []);
  useEffect(() => {
    const a = slug
      ? liveAnime.data?.anime || getAnimeDetails(slug)
      : null;
    const label = a
      ? a.title.english
      : location.pathname === "/"
        ? `${mode[0].toUpperCase() + mode.slice(1)} · A world beyond ordinary`
        : location.pathname
            .slice(1)
            .replaceAll("-", " ")
            .replace(/\b\w/g, (s) => s.toUpperCase());
    document.title =
      location.pathname === "/"
        ? `${modeBrand(mode)} | Discover series and stories`
        : `${modeBrand(mode)} | ${label}`;
    const description = a
      ? a.description.slice(0, 155)
      : pageDescription(location.pathname, mode);
    const meta = (property, content) => {
      let el = document.head.querySelector(`meta[property="${property}"]`);
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute("property", property);
        document.head.append(el);
      }
      el.content = content;
    };
    document.querySelector('meta[name="description"]').content = description;
    meta("og:title", document.title);
    meta("og:description", description);
    meta(
      "og:image",
      a?.banner || a?.poster || window.location.origin + "/og-image.jpg",
    );
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.append(canonical);
    }
    canonical.href = window.location.origin + location.pathname;
    document.querySelector("#anime-schema")?.remove();
    if (a) {
      const script = document.createElement("script");
      script.id = "anime-schema";
      script.type = "application/ld+json";
      script.textContent = JSON.stringify({
        "@context": "https://schema.org",
        "@type": a.type === "Movie" ? "Movie" : "TVSeries",
        name: a.title.english,
        image: a.poster,
        description: a.description,
        genre: a.genres,
        datePublished: a.releaseDate,
      });
      document.head.append(script);
    }
  }, [location.pathname, slug, liveAnime.data, mode]);
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {mode === "anime" ? <Header /> : <Suspense fallback={<div className="header-loading" />}><UniverseHeader /></Suspense>}
      {!online && (
        <div className="offline-notice" role="status">
          You’re offline. Your local watchlist is still here; live data and
          streaming need a connection.
        </div>
      )}
      <main id="main" className={location.pathname === "/" ? "home-main-reserved" : undefined}>
        <Suspense key={location.pathname} fallback={<Skeleton />}>
          <Routes>
            <Route
              path="read-listen"
              element={READ_LISTEN_ENABLED ? <ReadListen /> : <ComingSoon />}
            />
            <Route
              path="/"
              element={mode === "anime" ? <Home /> : <UniverseHome />}
            />
            <Route path="media/:id" element={<UniverseDetail />} />
            <Route path="read/:id/:chapterId" element={<Reader />} />
            <Route
              path="watchable"
              element={mode === "anime" ? <Watchable /> : <UniverseBrowse />}
            />
            {[
              "search",
              "movies",
              "tv",
              "most-popular",
              "top-airing",
              "recently-updated",
              "recently-added",
              "completed",
              "filter",
              "genres",
              "genre/:genre",
              "ova",
              "ona",
              "specials",
              "most-favorite",
              "new-releases",
            ].map((path) => (
              <Route
                key={path}
                path={path}
                element={mode === "anime" ? <Browse /> : <UniverseBrowse />}
              />
            ))}
            <Route path="anime/:slug" element={<Detail />} />
            <Route path="watch/:slug" element={<Watch />} />
            <Route
              path="watchlist"
              element={mode === "anime" ? <Library /> : <UniverseLibrary />}
            />
            <Route
              path="history"
              element={
                mode === "anime" ? (
                  <Library />
                ) : (
                  <div className="page">
                    {mode === "donghua" ? (
                      <DonghuaHistory />
                    ) : (
                      <ReadingHistory full />
                    )}
                  </div>
                )
              }
            />
            <Route path="schedule" element={<Schedule />} />
            {["about", "contact", "privacy", "copyright", "terms"].map(
              (path) => (
                <Route key={path} path={path} element={<Info />} />
              ),
            )}
            <Route path="*" element={<Info notFound />} />
          </Routes>
        </Suspense>
      </main>
      <div id="overview-slot" />
      {mode === "anime" ? (
        <Footer />
      ) : (
        <footer className="universe-footer">
          <div className="universe-footer-brand">
            <Link to="/">SoraiX <span>{mode[0].toUpperCase() + mode.slice(1)}</span></Link>
            <p>Watch. Read. Discover.</p>
          </div>
          <nav>
            <Link to="/about">About</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/copyright">Copyright</Link>
          </nav>
          <small>© {new Date().getFullYear()} SoraiX</small>
        </footer>
      )}
    </>
  );
}
