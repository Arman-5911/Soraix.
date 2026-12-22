import test from "node:test";
import assert from "node:assert/strict";
import {
  extractAnimeSaltServers,
  detectSeasonNumber,
} from "../server/animesalt.mjs";

test("detectSeasonNumber extracts season numbers from English, Romaji, and synonyms", () => {
  assert.equal(detectSeasonNumber({ title: { english: "Frieren: Beyond Journey's End" } }), 1);
  assert.equal(detectSeasonNumber({ title: { english: "Jujutsu Kaisen Season 2" } }), 2);
  assert.equal(detectSeasonNumber({ title: { romaji: "Sousou no Frieren 2nd Season" } }), 2);
  assert.equal(detectSeasonNumber({ title: { english: "Attack on Titan" }, synonyms: ["Shingeki no Kyojin 3rd Season"] }), 3);
});

test("extractAnimeSaltServers decodes Hindi, English, and Japanese AbyssPlayer links and rejects untrusted hosts", () => {
  const payload = Buffer.from(
    JSON.stringify([
      { language: "Hindi", link: "https://player.abyssplayer.com/OVbVA_iz5" },
      { language: "English", link: "https://player.abyssplayer.com/fsvUkVr8q" },
      { language: "Japanese", link: "https://player.abyssplayer.com/wUEgwahjs" },
      { language: "Hindi", link: "https://evil.example/bad" },
    ]),
  ).toString("base64");
  const html = `
    <iframe src="https://ravok.buzz/video/abc123"></iframe>
    <iframe data-src="https://animesalt.cx/wp-content/themes/torofilm/public/plyr/player.php?data=${payload}"></iframe>
  `;

  const hi = extractAnimeSaltServers(html, "hi");
  assert.equal(hi[0].url, "https://player.abyssplayer.com/OVbVA_iz5");
  assert.match(hi[0].name, /Hindi DUB/);
  assert.ok(hi.some((s) => s.url === "https://play.abyssplayer.com/OVbVA_iz5"));
  assert.ok(hi.some((s) => s.url === "https://abyssplayer.com/OVbVA_iz5"));
  assert.equal(hi.at(-1).url, "https://ravok.buzz/video/abc123");
  assert.ok(hi.every((s) => !s.url.includes("evil.example")));

  const dub = extractAnimeSaltServers(html, "dub");
  assert.equal(dub[0].url, "https://player.abyssplayer.com/fsvUkVr8q");
  assert.match(dub[0].name, /English DUB/);
  assert.ok(dub.every((s) => !/Hindi/i.test(s.name)));

  const sub = extractAnimeSaltServers(html, "sub");
  assert.equal(sub[0].url, "https://player.abyssplayer.com/wUEgwahjs");
  assert.match(sub[0].name, /Japanese SUB/);
  assert.ok(hi.every((s) => !/English DUB/i.test(s.name)));
});

test("extractAnimeSaltServers handles URL-encoded AnimeSky payloads and rewrites zephyrix hashes to ravok.buzz", () => {
  const payload = encodeURIComponent(
    Buffer.from(
      JSON.stringify([
        { language: "Hindi", link: "https://abyssplayer.com/OVbVA_iz5" },
      ]),
    ).toString("base64"),
  );
  const hash = "4c12343400ce0c1454ad4bc3860602b9";
  const html = `
    <iframe data-src="https://animesky.app/as-cdn/clone/multi-lang-plyr.php?data=${payload}"></iframe>
    <iframe src="https://play.zephyrix.org/video/${hash}"></iframe>
  `;
  const hi = extractAnimeSaltServers(html, "hi");
  assert.ok(hi.some((s) => s.url === "https://player.abyssplayer.com/OVbVA_iz5"));
  assert.ok(hi.some((s) => s.url === "https://play.abyssplayer.com/OVbVA_iz5"));
  assert.ok(hi.some((s) => s.url === "https://abyssplayer.com/OVbVA_iz5"));
  assert.ok(hi.some((s) => s.url === `https://ravok.buzz/video/${hash}`));
  assert.ok(hi.every((s) => !s.url.includes("zephyrix.org")));
});

test("extractAnimeSaltServers decodes URL-safe base64 with HTML entities, HIN labels, bare iframes, and zephyrix inside data", () => {
  const hash = "9a12343400ce0c1454ad4bc3860602b9";
  const rawBase64 = Buffer.from(
    JSON.stringify([
      { language: "HIN", link: `https://play.zephyrix.org/video/${hash}` },
      { language: "English", link: "https://player.abyssplayer.com/engOnly1" },
    ]),
  )
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const html = `
    <iframe data-src="https://animesalt.at/player.php?lang=1&amp;data=${rawBase64}"></iframe>
    <iframe src="https://player.abyssplayer.com/directMirror"></iframe>
    <iframe src="https://untrusted.example/embed/blocked"></iframe>
  `;
  const hi = extractAnimeSaltServers(html, "hi");
  assert.ok(hi.some((s) => s.url === `https://ravok.buzz/video/${hash}`));
  assert.ok(hi.some((s) => s.url === "https://player.abyssplayer.com/directMirror"));
  assert.ok(hi.every((s) => !s.url.includes("zephyrix.org")));
  assert.ok(hi.every((s) => !s.url.includes("engOnly1")));
  assert.ok(hi.every((s) => !s.url.includes("untrusted.example")));
});

