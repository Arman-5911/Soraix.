import React, { lazy, Suspense, useEffect, useState } from "react";
import { Routes, Route, useLocation, Link } from "react-router-dom";
import { Header, Footer, Skeleton } from "./components";
import { getAnimeDetails } from "./services/catalog";
import { useAnime } from "./services/live";
import { READ_LISTEN_ENABLED } from "./features";
import ComingSoon from "./ComingSoon";
import {
  SITE_NAME,
  OG_IMAGE_WIDTH,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_TYPE,
  OG_IMAGE_ALT,
  resolveOgImageUrl,
  pageDescription,
  getPageTitle,
  getPageKeywords,
  getRobotsContent,
  buildStructuredData,
} from "./pageMetadata";
import { useUniverse } from "./contentMode";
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
    const origin = window.location.origin;
    const pathname = location.pathname;
    const canonicalUrl = `${origin}${pathname}`;
    const a = slug
      ? liveAnime.data?.anime || getAnimeDetails(slug)
      : null;
    const animeTitle = a?.title?.english || a?.title?.romaji || "";
    const isMovie = a?.type === "Movie";
    const pageTitle = a && animeTitle
      ? `${animeTitle} — ${pathname.startsWith("/watch/") ? "Watch" : "Details"} | ${SITE_NAME}`
      : getPageTitle(pathname, mode);
    document.title = pageTitle;

    const cleanDesc = (a?.description || "").replace(/\s+/g, " ").trim();
    const description = cleanDesc
      ? cleanDesc.length > 158
        ? cleanDesc.slice(0, 155).trimEnd() + "…"
        : cleanDesc
      : pageDescription(pathname, mode);

    const dynamicImage = a?.banner || a?.poster || null;
    const hasCustomImage = Boolean(dynamicImage && /^https:\/\//i.test(dynamicImage));
    const ogImage = resolveOgImageUrl(origin, dynamicImage);
    const ogImageAlt = a && animeTitle ? `${animeTitle} on ${SITE_NAME}` : OG_IMAGE_ALT;
    const ogType = a ? (isMovie ? "video.movie" : "video.tv_show") : "website";
    const robots = getRobotsContent(pathname);
    const keywords = a?.genres?.length
      ? `${animeTitle}, ${a.genres.join(", ")}, anime, ${SITE_NAME}`
      : getPageKeywords(pathname, mode);

    const upsertMeta = (attr, key, content) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.append(el);
      }
      el.setAttribute("content", content);
    };
    const removeMeta = (attr, key) => {
      document.head.querySelectorAll(`meta[${attr}="${key}"]`).forEach((el) => el.remove());
    };

    upsertMeta("name", "description", description);
    upsertMeta("name", "keywords", keywords);
    upsertMeta("name", "robots", robots);
    upsertMeta("name", "googlebot", robots);

    upsertMeta("property", "og:type", ogType);
    upsertMeta("property", "og:site_name", SITE_NAME);
    upsertMeta("property", "og:locale", "en_US");
    upsertMeta("property", "og:url", canonicalUrl);
    upsertMeta("property", "og:title", pageTitle);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:image", ogImage);
    upsertMeta("property", "og:image:secure_url", ogImage);
    upsertMeta("property", "og:image:alt", ogImageAlt);
    if (hasCustomImage) {
      removeMeta("property", "og:image:width");
      removeMeta("property", "og:image:height");
      removeMeta("property", "og:image:type");
    } else {
      upsertMeta("property", "og:image:type", OG_IMAGE_TYPE);
      upsertMeta("property", "og:image:width", String(OG_IMAGE_WIDTH));
      upsertMeta("property", "og:image:height", String(OG_IMAGE_HEIGHT));
    }

    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:url", canonicalUrl);
    upsertMeta("name", "twitter:title", pageTitle);
    upsertMeta("name", "twitter:description", description);
    upsertMeta("name", "twitter:image", ogImage);
    upsertMeta("name", "twitter:image:alt", ogImageAlt);

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.append(canonical);
    }
    canonical.href = canonicalUrl;

    let websiteSchema = document.querySelector("#website-schema");
    if (!websiteSchema) {
      websiteSchema = document.createElement("script");
      websiteSchema.id = "website-schema";
      websiteSchema.type = "application/ld+json";
      document.head.append(websiteSchema);
    }
    websiteSchema.textContent = JSON.stringify(
      buildStructuredData({
        base: origin,
        pathname,
        title: pageTitle,
        description,
        imageUrl: resolveOgImageUrl(origin),
      }),
    );

    document.querySelector("#anime-schema")?.remove();
    if (a && animeTitle) {
      const schema = {
        "@context": "https://schema.org",
        "@type": isMovie ? "Movie" : "TVSeries",
        name: animeTitle,
        ...(a.title?.romaji && a.title.romaji !== animeTitle ? { alternateName: a.title.romaji } : {}),
        url: canonicalUrl,
        ...(a.poster ? { image: a.poster } : {}),
        ...(cleanDesc ? { description: cleanDesc } : {}),
        ...(a.genres?.length ? { genre: a.genres } : {}),
        ...(a.releaseDate ? { datePublished: a.releaseDate } : {}),
        ...(Number(a.score) > 0
          ? {
              aggregateRating: {
                "@type": "AggregateRating",
                ratingValue: Number(a.score),
                bestRating: 10,
                worstRating: 0,
              },
            }
          : {}),
      };
      const script = document.createElement("script");
      script.id = "anime-schema";
      script.type = "application/ld+json";
      script.textContent = JSON.stringify(schema);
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
