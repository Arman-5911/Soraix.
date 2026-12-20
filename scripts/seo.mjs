import { genreNames, genrePath } from "../src/landingContent.js";
import { DEFAULT_SITE_URL, normalizeBaseUrl } from "../src/pageMetadata.js";
import fs from "node:fs/promises";

try {
  process.loadEnvFile();
} catch {}

const base = normalizeBaseUrl(
  process.env.SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : DEFAULT_SITE_URL),
);
const today = new Date().toISOString().slice(0, 10);

const entries = [
  { path: "/", changefreq: "daily", priority: "1.0" },
  { path: "/top-airing", changefreq: "daily", priority: "0.9" },
  { path: "/most-popular", changefreq: "daily", priority: "0.9" },
  { path: "/recently-updated", changefreq: "daily", priority: "0.9" },
  { path: "/recently-added", changefreq: "daily", priority: "0.8" },
  { path: "/new-releases", changefreq: "daily", priority: "0.8" },
  { path: "/watchable", changefreq: "daily", priority: "0.9" },
  { path: "/movies", changefreq: "weekly", priority: "0.8" },
  { path: "/tv", changefreq: "weekly", priority: "0.8" },
  { path: "/completed", changefreq: "weekly", priority: "0.8" },
  { path: "/most-favorite", changefreq: "weekly", priority: "0.8" },
  { path: "/ova", changefreq: "weekly", priority: "0.7" },
  { path: "/ona", changefreq: "weekly", priority: "0.7" },
  { path: "/specials", changefreq: "weekly", priority: "0.7" },
  { path: "/genres", changefreq: "weekly", priority: "0.8" },
  { path: "/schedule", changefreq: "daily", priority: "0.9" },
  ...genreNames.map((g) => ({ path: genrePath(g), changefreq: "weekly", priority: "0.7" })),
  { path: "/about", changefreq: "monthly", priority: "0.5" },
  { path: "/contact", changefreq: "monthly", priority: "0.4" },
  { path: "/privacy", changefreq: "monthly", priority: "0.3" },
  { path: "/copyright", changefreq: "monthly", priority: "0.3" },
  { path: "/terms", changefreq: "monthly", priority: "0.3" },
];

const sitemapXml =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  entries
    .map(
      ({ path, changefreq, priority }) =>
        `  <url>\n    <loc>${base}${encodeURI(path)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`,
    )
    .join("\n") +
  "\n</urlset>\n";

const robotsTxt = [
  "User-agent: *",
  "Allow: /",
  "Disallow: /api/",
  "Disallow: /watch/",
  "Disallow: /read/",
  "Disallow: /history",
  "Disallow: /watchlist",
  "Disallow: /search",
  "Disallow: /filter",
  "",
  `Sitemap: ${base}/sitemap.xml`,
  "",
].join("\n");

await fs.writeFile("public/sitemap.xml", sitemapXml);
await fs.writeFile("public/robots.txt", robotsTxt);
console.log(`Generated sitemap (${entries.length} URLs) and robots.txt for ${base}`);
