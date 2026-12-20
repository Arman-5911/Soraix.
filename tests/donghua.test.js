import test from "node:test";
import assert from "node:assert/strict";
import {
  extractDonghuaEmbeds,
  resolveDonghuaServers,
} from "../server/donghua.mjs";

const b64 = (str) => Buffer.from(str, "utf8").toString("base64");

test("extractDonghuaEmbeds decodes clean allowlisted embeds and drops Indonesian/ad iframes", () => {
  const html = `
    <select class="mirror">
      <option value="">Select Video Server</option>
      <option value="${b64('<iframe src="https://geo.dailymotion.com/player/xhojl.html?video=abc123"></iframe>')}">Hardsub English Dailymotion</option>
      <option value="${b64('<iframe src="https://geo.dailymotion.com/player/xhojl.html?video=indo999"></iframe>')}">Hardsub Indonesia Dailymotion</option>
      <option value="${b64('<iframe src="//ok.ru/videoembed/123456789?nochat=1"></iframe>')}">OK.ru English</option>
      <option value="${b64('<iframe src="https://rumble.com/embed/v7abc/?pub=1"></iframe>')}">Rumble English</option>
      <option value="${b64('<iframe src="https://evil-ads.example/pop.html"></iframe>')}">Ad Server</option>
    </select>
  `;
  const servers = extractDonghuaEmbeds(html, "AnimeXin");
  assert.deepEqual(
    servers.map((s) => s.url),
    [
      "https://geo.dailymotion.com/player/xhojl.html?video=abc123",
      "https://ok.ru/videoembed/123456789?nochat=1",
      "https://rumble.com/embed/v7abc/?pub=1",
    ],
  );
  assert.equal(servers[0].name, "Dailymotion (AnimeXin) · SUB");
});

test("resolveDonghuaServers skips non-sub audio and honors STREAMING_PROVIDER=none", async () => {
  assert.deepEqual(
    await resolveDonghuaServers(1, "hi", {
      title: { english: "Link Click" },
      country: "CN",
    }),
    [],
  );
  const prev = process.env.STREAMING_PROVIDER;
  process.env.STREAMING_PROVIDER = "none";
  try {
    assert.deepEqual(
      await resolveDonghuaServers(1, "sub", {
        title: { english: "Link Click" },
        country: "CN",
      }),
      [],
    );
  } finally {
    if (prev === undefined) delete process.env.STREAMING_PROVIDER;
    else process.env.STREAMING_PROVIDER = prev;
  }
});
