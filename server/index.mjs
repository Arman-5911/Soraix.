import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { apiHandler } from "./api.mjs";
import { applySecurityHeaders } from "./security-headers.mjs";
import { restrictedPath } from "./request-guard.mjs";
import { isSiteRoute } from "./site-routes.mjs";
try {
  process.loadEnvFile();
} catch {}
const gzipAsync = promisify(zlib.gzip);
const brotliAsync = promisify(zlib.brotliCompress);
const compressible = new Set([".html", ".js", ".css", ".json", ".svg", ".xml", ".txt"]);
const compressedCache = new Map();
const MAX_COMPRESSED_BYTES = 16 * 1024 * 1024;
let compressedBytes = 0;

async function getCompressed(key, body, encoding) {
  const cached = compressedCache.get(key);
  if (cached) {
    compressedCache.delete(key);
    compressedCache.set(key, cached);
    return cached;
  }
  const result =
    encoding === "br"
      ? await brotliAsync(body, {
          params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
        })
      : await gzipAsync(body, { level: 6 });
  while (
    compressedCache.size &&
    compressedBytes + result.length > MAX_COMPRESSED_BYTES
  ) {
    const first = compressedCache.keys().next().value;
    compressedBytes -= compressedCache.get(first).length;
    compressedCache.delete(first);
  }
  compressedCache.set(key, result);
  compressedBytes += result.length;
  return result;
}

const root = path.resolve(fileURLToPath(new URL("../dist/", import.meta.url)));
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".xml": "application/xml",
  ".txt": "text/plain",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};
const server = http.createServer(async (req, res) => {
  applySecurityHeaders(res);
  if (await apiHandler(req, res)) return;
  if (!["GET", "HEAD"].includes(req.method)) {
    res.writeHead(405);
    res.end();
    return;
  }
  try {
    const pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
    if (restrictedPath(pathname)) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    let file = path.resolve(root, "." + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    let stat;
    try {
      stat = await fs.stat(file);
      if (stat.isDirectory()) {
        file = path.join(file, "index.html");
        stat = await fs.stat(file);
      }
      if (!stat.isFile()) throw new Error("Not a file");
    } catch {
      if (path.extname(pathname)) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      if (!isSiteRoute(pathname)) {
        res.statusCode = 404;
        file = path.join(root, "404.html");
      } else file = path.join(root, "spa.html");
      stat = await fs.stat(file);
    }
    const real = await fs.realpath(file);
    if (!real.startsWith(root + path.sep)) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(file);
    const cacheControl =
      file.includes(path.sep + "assets" + path.sep) ||
      file.endsWith(path.sep + "Rajdhani-Bold-latin-v1.woff2")
        ? "public,max-age=31536000,immutable"
        : file.includes(path.sep + "artwork" + path.sep) ||
            file.includes(path.sep + "fonts" + path.sep)
          ? "public,max-age=604800,stale-while-revalidate=86400"
          : ext === ".svg" || ext === ".jpg" || ext === ".png" || ext === ".webp"
            ? "public,max-age=86400"
            : "no-cache";
    const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
    res.setHeader("Content-Type", types[ext] || "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cache-Control", cacheControl);
    res.setHeader("ETag", etag);
    if (res.statusCode !== 404 && req.headers["if-none-match"] === etag) {
      res.statusCode = 304;
      res.end();
      return;
    }
    const raw = await fs.readFile(real);
    let body = raw;
    if (compressible.has(ext) && raw.length >= 1024) {
      const accept = String(req.headers["accept-encoding"] || "");
      const encoding = accept.includes("br")
        ? "br"
        : accept.includes("gzip")
          ? "gzip"
          : null;
      if (encoding) {
        const key = `${encoding}:${real}:${stat.size}:${Math.trunc(stat.mtimeMs)}`;
        const encoded = await getCompressed(key, raw, encoding);
        if (encoded.length < raw.length) {
          body = encoded;
          res.setHeader("Content-Encoding", encoding);
          res.setHeader("Vary", "Accept-Encoding");
        }
      }
    }
    res.setHeader("Content-Length", String(body.length));
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(500);
    res.end(
      "Build the application with npm run build before starting the production server.",
    );
  }
});
server.listen(Number(process.env.PORT) || 3000, "0.0.0.0", () =>
  console.log(
    `SoraiX live server: http://localhost:${process.env.PORT || 3000}`,
  ),
);
