import test from "node:test";
import assert from "node:assert/strict";
import {
  ravokUrl,
  ravokDeliveryUrl,
  extractRavokHash,
  rewriteRavokManifest,
} from "../server/ravok.mjs";

test("ravokUrl allows only HTTPS ravok.buzz HLS playlists and as-cdn*.top segments", () => {
  assert.equal(
    ravokUrl("https://ravok.buzz/cdn/hls/abc123/master.m3u8?md5=x&expires=1")
      .hostname,
    "ravok.buzz",
  );
  assert.equal(
    ravokUrl("https://ravok.buzz/hls/VFdjTjZh").hostname,
    "ravok.buzz",
  );
  assert.equal(
    ravokUrl("https://as-cdn27.top/p/MpsBsXE9.js").hostname,
    "as-cdn27.top",
  );
  assert.throws(() => ravokUrl("http://ravok.buzz/hls/abc"));
  assert.throws(() => ravokUrl("https://evil.example/hls/abc"));
  assert.throws(() => ravokUrl("https://ravok.buzz/video/abc"));
  assert.throws(() => ravokUrl("https://user:pass@ravok.buzz/hls/abc"));
  assert.throws(() => ravokUrl("https://as-cdn27.top:8443/p/abc.js"));
});

test("extractRavokHash finds 32-hex ravok video hashes", () => {
  assert.equal(
    extractRavokHash([
      { url: "https://player.abyssplayer.com/OVbVA_iz5" },
      { url: "https://ravok.buzz/video/4c12343400ce0c1454ad4bc3860602b9" },
    ]),
    "4c12343400ce0c1454ad4bc3860602b9",
  );
  assert.equal(
    extractRavokHash([{ url: "https://ravok.buzz/video/not-a-hash" }]),
    null,
  );
});

test("rewriteRavokManifest isolates Hindi and English audio tracks and rejects missing tracks", () => {
  const master = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",LANGUAGE="jpn",NAME="Japanese",DEFAULT=NO,AUTOSELECT=YES,URI="/hls/jpn"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",LANGUAGE="eng",NAME="English",DEFAULT=NO,AUTOSELECT=YES,URI="/hls/eng"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",LANGUAGE="hin",NAME="Hindi",DEFAULT=NO,AUTOSELECT=YES,URI="/hls/hin"',
    '#EXT-X-STREAM-INF:BANDWIDTH=2048000,RESOLUTION=1280x720,AUDIO="audio"',
    "/hls/720p",
  ].join("\n");
  const base = "https://ravok.buzz/cdn/hls/abc/master.m3u8";

  const hi = rewriteRavokManifest(master, base, "hi");
  assert.ok(hi.includes('LANGUAGE="hin"'));
  assert.ok(hi.includes("DEFAULT=YES"));
  assert.ok(!hi.includes('LANGUAGE="eng"'));
  assert.ok(!hi.includes('LANGUAGE="jpn"'));
  assert.ok(hi.includes("/api/ravok-media?token="));

  const dub = rewriteRavokManifest(master, base, "dub");
  assert.ok(dub.includes('LANGUAGE="eng"'));
  assert.ok(!dub.includes('LANGUAGE="hin"'));

  const noHindi = master
    .split("\n")
    .filter((l) => !l.includes('LANGUAGE="hin"'))
    .join("\n");
  assert.equal(rewriteRavokManifest(noHindi, base, "hi"), null);
  assert.ok(
    ravokDeliveryUrl("https://ravok.buzz/cdn/hls/abc/master.m3u8", "hi").includes(
      "&audio=hi",
    ),
  );
});
