import fs from "node:fs/promises";
import path from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import {
  LandingContent,
  landingPaths,
  genreNames,
  genrePath,
  landingTitle,
} from "../src/landingContent.js";
import {
  DEFAULT_SITE_URL,
  SITE_NAME,
  OG_IMAGE_WIDTH,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_TYPE,
  OG_IMAGE_ALT,
  normalizeBaseUrl,
  resolveOgImageUrl,
  pageDescription,
  getPageTitle,
  getPageKeywords,
  getRobotsContent,
  buildStructuredData,
} from "../src/pageMetadata.js";

try {
  process.loadEnvFile();
} catch {}

const base = normalizeBaseUrl(
  process.env.SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : DEFAULT_SITE_URL),
);
const ogImageUrl = resolveOgImageUrl(base);

const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

function replaceMeta(html, attr, name, content) {
  const safe = escape(content);
  const re = new RegExp(`(<meta\\s+${attr}="${name}"\\s+content=")[^"]*("\\s*/?>)`, "i");
  if (re.test(html)) return html.replace(re, `$1${safe}$2`);
  return html.replace("</head>", `    <meta ${attr}="${name}" content="${safe}" />\n  </head>`);
}

function replaceLink(html, rel, href) {
  const safe = escape(href);
  const re = new RegExp(`(<link\\s+rel="${rel}"\\s+href=")[^"]*("\\s*/?>)`, "i");
  if (re.test(html)) return html.replace(re, `$1${safe}$2`);
  return html.replace("</head>", `    <link rel="${rel}" href="${safe}" />\n  </head>`);
}

function replaceJsonLd(html, id, data) {
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  const re = new RegExp(`<script\\s+type="application/ld\\+json"\\s+id="${id}">[\\s\\S]*?<\\/script>`, "i");
  const tag = `<script type="application/ld+json" id="${id}">${json}</script>`;
  if (re.test(html)) return html.replace(re, tag);
  return html.replace("</head>", `    ${tag}\n  </head>`);
}

function applyRouteHead(html, route) {
  const url = `${base}${route === "/" ? "/" : encodeURI(route)}`;
  const title = getPageTitle(route);
  const description = pageDescription(route);
  const keywords = getPageKeywords(route);
  const robots = getRobotsContent(route);
  const schema = buildStructuredData({
    base,
    pathname: route,
    title,
    description,
    imageUrl: ogImageUrl,
  });

  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escape(title)}</title>`);
  out = replaceMeta(out, "name", "description", description);
  out = replaceMeta(out, "name", "keywords", keywords);
  out = replaceMeta(out, "name", "robots", robots);
  out = replaceMeta(out, "name", "googlebot", robots);
  out = replaceLink(out, "canonical", url);
  out = replaceMeta(out, "property", "og:type", "website");
  out = replaceMeta(out, "property", "og:site_name", SITE_NAME);
  out = replaceMeta(out, "property", "og:locale", "en_US");
  out = replaceMeta(out, "property", "og:url", url);
  out = replaceMeta(out, "property", "og:title", title);
  out = replaceMeta(out, "property", "og:description", description);
  out = replaceMeta(out, "property", "og:image", ogImageUrl);
  out = replaceMeta(out, "property", "og:image:secure_url", ogImageUrl);
  out = replaceMeta(out, "property", "og:image:type", OG_IMAGE_TYPE);
  out = replaceMeta(out, "property", "og:image:width", String(OG_IMAGE_WIDTH));
  out = replaceMeta(out, "property", "og:image:height", String(OG_IMAGE_HEIGHT));
  out = replaceMeta(out, "property", "og:image:alt", OG_IMAGE_ALT);
  out = replaceMeta(out, "name", "twitter:card", "summary_large_image");
  out = replaceMeta(out, "name", "twitter:url", url);
  out = replaceMeta(out, "name", "twitter:title", title);
  out = replaceMeta(out, "name", "twitter:description", description);
  out = replaceMeta(out, "name", "twitter:image", ogImageUrl);
  out = replaceMeta(out, "name", "twitter:image:alt", OG_IMAGE_ALT);
  out = replaceJsonLd(out, "website-schema", schema);
  return out;
}

const template = await fs.readFile("dist/index.html", "utf8");

// Keep dist/spa.html free of landing-overview markup while ensuring absolute origin URLs match the build target.
await fs.writeFile("dist/spa.html", applyRouteHead(template, "/"));

const overviewRoutes = new Set([...landingPaths, ...genreNames.map(genrePath)]);
const metadataOnlyRoutes = [
  "/recently-updated",
  "/recently-added",
  "/watchable",
  "/ova",
  "/ona",
  "/specials",
  "/most-favorite",
  "/new-releases",
  "/about",
  "/contact",
  "/privacy",
  "/copyright",
  "/terms",
];
const allRoutes = [...overviewRoutes, ...metadataOnlyRoutes];

for (const route of allRoutes) {
  let html = applyRouteHead(template, route);
  if (route === "/") {
    html = html.replace(
      "</head>",
      '    <link rel="preload" href="/api/home" as="fetch" crossorigin />\n  </head>',
    );
  }
  if (overviewRoutes.has(route)) {
    html = html.replace(
      '<div id="site-overview"></div>',
      `<div id="site-overview">${renderToString(React.createElement(LandingContent, { pathname: route }))}</div>`,
    );
  }
  const directory = route === "/" ? "dist" : path.join("dist", route.slice(1));
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, "index.html"), html);
}

await fs.writeFile(
  "dist/llms.txt",
  `# ${SITE_NAME}\n\nAnime and comics discovery with live provider-dependent playback and reading. No account required.\n\n## Key pages\n${landingPaths.map((p) => `- [${landingTitle(p)}](${base}${encodeURI(p)})`).join("\n")}\n\nCatalogue listings do not guarantee available episodes or chapters.\n`,
);

console.log(
  `Prerendered ${overviewRoutes.size} landing overviews and ${metadataOnlyRoutes.length} metadata-only routes for ${base} (live catalogue stays client-rendered).`,
);
