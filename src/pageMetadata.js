export const DEFAULT_SITE_URL = "https://soraix.vercel.app";
export const SITE_NAME = "SoraiX";
export const OG_IMAGE_PATH = "/og-image.jpg?v=3";
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const OG_IMAGE_TYPE = "image/jpeg";
export const OG_IMAGE_ALT =
  "SoraiX — A world beyond ordinary. Discover anime, manga, manhwa, manhua and donghua.";

const DEFAULT_DESCRIPTION =
  "Discover anime series, movies, manga, manhwa, manhua and donghua on SoraiX. Track airing broadcasts, compare ratings and save your local library.";

const descriptions = {
  movies:
    "Discover anime movies on SoraiX. Compare ratings, explore genres and find your next film.",
  tv: "Explore anime TV series on SoraiX, from completed stories to currently airing shows.",
  "top-airing":
    "Explore currently airing anime on SoraiX and follow the shows releasing new episodes.",
  "most-popular":
    "Browse popular anime on SoraiX and discover series and movies for your watchlist.",
  "recently-updated":
    "Catch recently updated anime on SoraiX with the latest episode and listing activity.",
  "recently-added":
    "Browse recently added anime on SoraiX and discover newly listed series and films.",
  completed:
    "Find completed anime on SoraiX and choose your next finished series to watch.",
  schedule:
    "Follow upcoming anime broadcasts with the SoraiX release schedule in your local timezone.",
  genres:
    "Explore anime by genre on SoraiX, including action, comedy, fantasy, romance and more.",
  filter:
    "Search and filter the SoraiX anime catalogue by genre, year, format, rating and release status.",
  search:
    "Search anime, manga, manhwa, manhua and donghua titles across the live SoraiX catalogue.",
  watchable:
    "Find listed episodes on SoraiX with SUB, English DUB and Hindi DUB availability from connected sources.",
  ova: "Explore anime OVA releases on SoraiX. Browse special episodes, ratings and genres.",
  ona: "Explore anime ONA web series on SoraiX. Discover original net animation across genres.",
  specials:
    "Browse anime specials on SoraiX, including bonus episodes, side stories and recap releases.",
  "most-favorite":
    "Discover the most favorited anime on SoraiX, ranked by community favorites and ratings.",
  "new-releases":
    "Explore newly released anime series and movies on SoraiX from recent seasons.",
  watchlist:
    "Manage your saved SoraiX watchlist, reading library and local export or import backup.",
  history:
    "Return to your local SoraiX watch history and continue reading chapters where you left off.",
  about:
    "Learn about SoraiX, a live anime and comics discovery platform powered by AniList metadata with local watchlists and no account required.",
  contact:
    "Contact and support information for SoraiX, including guidance on external streaming providers.",
  privacy:
    "Read how SoraiX keeps your watchlist, reading progress and preferences private in your browser with no account required.",
  copyright:
    "Review SoraiX copyright, metadata attribution and third-party rights-holder policies.",
  terms:
    "Read the terms for using SoraiX, covering live catalogue metadata, broadcast schedules and local browser storage.",
  "read-listen":
    "Read and listen to stories on SoraiX with integrated chapter playback and narration tools.",
};

const pageTitles = {
  movies: "Anime Movies — Discover & Compare Films | SoraiX",
  tv: "Anime TV Series — Airing & Completed Shows | SoraiX",
  "top-airing": "Top Airing Anime — Current Season Shows | SoraiX",
  "most-popular": "Most Popular Anime — Fan Favorites | SoraiX",
  "recently-updated": "Recently Updated Anime — Latest Activity | SoraiX",
  "recently-added": "Recently Added Anime — New Listings | SoraiX",
  completed: "Completed Anime — Finished Series to Binge | SoraiX",
  schedule: "Anime Release Schedule — Weekly Airings | SoraiX",
  genres: "Anime Genres — Browse Every Category | SoraiX",
  filter: "Search & Filter Anime Catalogue | SoraiX",
  search: "Search Anime & Comics | SoraiX",
  watchable: "Watch on SoraiX — SUB, English & Hindi DUB",
  ova: "Anime OVAs — Original Video Animation | SoraiX",
  ona: "Anime ONAs — Original Net Animation | SoraiX",
  specials: "Anime Specials & Bonus Episodes | SoraiX",
  "most-favorite": "Most Favorite Anime — Top Community Picks | SoraiX",
  "new-releases": "New Anime Releases — Latest Seasons | SoraiX",
  watchlist: "My Watchlist & Library | SoraiX",
  history: "Watch & Reading History | SoraiX",
  about: "About SoraiX — Anime & Comics Discovery",
  contact: "Contact & Support | SoraiX",
  privacy: "Privacy Policy — Local-First Storage | SoraiX",
  copyright: "Copyright & Attribution | SoraiX",
  terms: "Terms of Use | SoraiX",
  "read-listen": "Read & Listen | SoraiX",
};

const NOINDEX_ROUTES = ["/watch/", "/read/", "/watchlist", "/history", "/search", "/filter"];

const readable = (value) => value.replaceAll("-", " ");
const titleCase = (value) =>
  readable(decodeURIComponent(value)).replace(/\b\w/g, (ch) => ch.toUpperCase());

export function normalizeBaseUrl(rawUrl) {
  try {
    return new URL(rawUrl || DEFAULT_SITE_URL).origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function resolveOgImageUrl(base = DEFAULT_SITE_URL, candidate = null) {
  if (candidate && /^https:\/\//i.test(candidate)) return candidate;
  return `${normalizeBaseUrl(base)}${OG_IMAGE_PATH}`;
}

export function pageDescription(pathname, mode = "anime") {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "genre" && parts[1]) {
    return `Explore ${readable(decodeURIComponent(parts[1]))} ${mode} on SoraiX. Browse titles, compare ratings and discover stories in this genre.`;
  }
  if (mode !== "anime") {
    return `Explore ${mode} on SoraiX${parts.length ? ` — ${readable(decodeURIComponent(parts[0]))}` : ""}. Discover titles, related adaptations and keep your progress in your local library.`;
  }
  return (
    descriptions[parts[0]] ||
    (parts.length
      ? `${readable(decodeURIComponent(parts[0]))} on SoraiX. Explore anime and manage your local viewing experience.`
      : DEFAULT_DESCRIPTION)
  );
}

export function getPageTitle(pathname, mode = "anime") {
  const parts = pathname.split("/").filter(Boolean);
  const modeLabel = mode[0].toUpperCase() + mode.slice(1);
  if (!parts.length) {
    return mode === "anime"
      ? "SoraiX — Anime, Manga, Manhwa, Manhua & Donghua"
      : `SoraiX ${modeLabel} — Discover & Track Stories`;
  }
  if (parts[0] === "genre" && parts[1]) {
    const genre = titleCase(parts[1]);
    return `${genre} ${modeLabel} — Series, Movies & Ratings | SoraiX`;
  }
  if (mode !== "anime" && !["about", "contact", "privacy", "copyright", "terms"].includes(parts[0])) {
    return `${titleCase(parts[0])} — SoraiX ${modeLabel}`;
  }
  return pageTitles[parts[0]] || `${titleCase(parts[0])} | SoraiX`;
}

export function getPageKeywords(pathname, mode = "anime") {
  const parts = pathname.split("/").filter(Boolean);
  const base = [
    "SoraiX",
    "anime",
    "anime discovery",
    "anime schedule",
    "manga",
    "manhwa",
    "manhua",
    "donghua",
    "watchlist",
  ];
  if (parts[0] === "genre" && parts[1]) {
    const genre = readable(decodeURIComponent(parts[1]));
    return `${genre} ${mode}, best ${genre} ${mode}, ${genre} series, ${base.join(", ")}`;
  }
  if (parts[0] === "movies") return `anime movies, best anime films, ${base.join(", ")}`;
  if (parts[0] === "tv") return `anime TV series, airing anime, completed anime, ${base.join(", ")}`;
  if (parts[0] === "schedule") return `anime release schedule, airing times, weekly anime, ${base.join(", ")}`;
  if (parts[0] === "watchable") return `anime SUB, anime English DUB, anime Hindi DUB, ${base.join(", ")}`;
  if (mode !== "anime") return `${mode}, read ${mode}, ${mode} library, ${base.join(", ")}`;
  return `SoraiX, anime, anime streaming, anime discovery, anime schedule, anime movies, anime TV series, manga reader, manhwa, manhua, donghua, Hindi DUB anime, English DUB anime`;
}

export function isNoIndexRoute(pathname) {
  return NOINDEX_ROUTES.some((prefix) =>
    prefix.endsWith("/") ? pathname.startsWith(prefix) : pathname === prefix || pathname.startsWith(prefix + "/"),
  );
}

export function getRobotsContent(pathname) {
  return isNoIndexRoute(pathname)
    ? "noindex, follow"
    : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
}

export function getBreadcrumbs(base, pathname) {
  const origin = normalizeBaseUrl(base);
  const parts = pathname.split("/").filter(Boolean);
  if (!parts.length) return [];
  const items = [{ "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` }];
  if (parts[0] === "genre" && parts[1]) {
    items.push({ "@type": "ListItem", position: 2, name: "Genres", item: `${origin}/genres` });
    items.push({
      "@type": "ListItem",
      position: 3,
      name: titleCase(parts[1]),
      item: `${origin}${encodeURI(pathname)}`,
    });
    return items;
  }
  items.push({
    "@type": "ListItem",
    position: 2,
    name: titleCase(parts[0]),
    item: `${origin}${encodeURI(pathname)}`,
  });
  return items;
}

export function buildStructuredData({
  base = DEFAULT_SITE_URL,
  pathname = "/",
  title = getPageTitle(pathname),
  description = pageDescription(pathname),
  imageUrl = resolveOgImageUrl(base),
} = {}) {
  const origin = normalizeBaseUrl(base);
  const canonicalUrl = `${origin}${pathname === "/" ? "/" : encodeURI(pathname)}`;
  const websiteId = `${origin}/#website`;
  const orgId = `${origin}/#organization`;
  const webAppId = `${origin}/#webapp`;
  const graph = [
    {
      "@type": "WebSite",
      "@id": websiteId,
      name: SITE_NAME,
      alternateName: "ソライX",
      url: `${origin}/`,
      description: DEFAULT_DESCRIPTION,
      inLanguage: "en",
      publisher: { "@id": orgId },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${origin}/search?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "Organization",
      "@id": orgId,
      name: SITE_NAME,
      alternateName: "ソライX",
      url: `${origin}/`,
      description: DEFAULT_DESCRIPTION,
      logo: {
        "@type": "ImageObject",
        url: `${origin}/apple-touch-icon.png?v=2`,
        width: 180,
        height: 180,
      },
      image: imageUrl,
    },
  ];

  if (pathname === "/") {
    graph.push({
      "@type": "WebApplication",
      "@id": webAppId,
      name: SITE_NAME,
      url: `${origin}/`,
      applicationCategory: "EntertainmentApplication",
      operatingSystem: "All",
      browserRequirements: "Requires JavaScript for live catalogue and playback.",
      description: DEFAULT_DESCRIPTION,
      screenshot: imageUrl,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
      publisher: { "@id": orgId },
    });
  } else {
    const pageType =
      pathname === "/about"
        ? "AboutPage"
        : pathname === "/contact"
          ? "ContactPage"
          : [
                "/movies",
                "/tv",
                "/top-airing",
                "/most-popular",
                "/recently-updated",
                "/recently-added",
                "/completed",
                "/genres",
                "/watchable",
                "/ova",
                "/ona",
                "/specials",
                "/most-favorite",
                "/new-releases",
              ].includes(pathname) || pathname.startsWith("/genre/")
            ? "CollectionPage"
            : "WebPage";

    graph.push({
      "@type": pageType,
      "@id": `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: title,
      description,
      isPartOf: { "@id": websiteId },
      primaryImageOfPage: {
        "@type": "ImageObject",
        url: imageUrl,
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
      },
      inLanguage: "en",
    });

    const breadcrumbs = getBreadcrumbs(origin, pathname);
    if (breadcrumbs.length) {
      graph.push({
        "@type": "BreadcrumbList",
        "@id": `${canonicalUrl}#breadcrumb`,
        itemListElement: breadcrumbs,
      });
    }
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}
