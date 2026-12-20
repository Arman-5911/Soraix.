import test from "node:test";
import assert from "node:assert/strict";
import {
  isExtraChapterId,
  matchDemonicSeries,
  parseDemonicChapters,
  matchMangaPillSeries,
  parseMangaPillChapters,
  matchFlameSeries,
  extraReadingPages,
} from "../server/extra-reading.mjs";
import { matchBook } from "../server/universe.mjs";

test("isExtraChapterId accepts valid dm_/mp_/fc_ IDs and rejects traversal or garbage", () => {
  assert.equal(isExtraChapterId("dm_19_0"), true);
  assert.equal(isExtraChapterId("dm_19_12.5"), true);
  assert.equal(isExtraChapterId("mp_4270-10001000"), true);
  assert.equal(isExtraChapterId("fc_2_0c9db8012fbd1257"), true);
  assert.equal(isExtraChapterId("dm_19_../../etc"), false);
  assert.equal(isExtraChapterId("mp_abc-123"), false);
  assert.equal(isExtraChapterId("fc_2_short"), false);
});

test("DemonicScans matcher and chapter parser handle exact titles and decimals", () => {
  const item = { title: { english: "Magic Emperor" }, synonyms: [] };
  const searchHtml =
    '<a href="/manga/Magic-Emperor"><div>Magic Emperor 26686402</div></a><a href="/manga/Magic-Emperor-2"><div>Magic Emperor 2</div></a>';
  assert.equal(
    matchDemonicSeries(searchHtml, item),
    "https://demonicscans.org/manga/Magic-Emperor",
  );
  const seriesHtml =
    '<div id="chapters-list"><a href="/chaptered.php?manga=19&chapter=10.5">Chapter 10.5</a><a href="/chaptered.php?manga=19&chapter=0">Chapter 0</a><a href="https://evil.example/chaptered.php?manga=19&chapter=1">Bad</a></div>';
  assert.deepEqual(
    parseDemonicChapters(seriesHtml).map((c) => [c.id, c.number]),
    [
      ["dm_19_0", "0"],
      ["dm_19_10.5", "10.5"],
    ],
  );
});

test("MangaPill matcher skips light-novel entries and parses chapter IDs cleanly", () => {
  const item = { title: { english: "Solo Leveling" }, synonyms: [] };
  const searchHtml =
    '<a href="/manga/8136/solo-leveling-novel"><div class="font-black">Solo Leveling Novel</div></a>' +
    '<a href="/manga/100/solo-leveling"><div class="font-black">Solo Leveling</div></a>';
  assert.equal(
    matchMangaPillSeries(searchHtml, item),
    "https://mangapill.com/manga/100/solo-leveling",
  );
  const seriesHtml =
    '<a href="/chapters/100-10002000/solo-leveling-chapter-2">Chapter 2</a>' +
    '<a href="/chapters/100-10001000/solo-leveling-chapter-1">Chapter 1</a>';
  assert.deepEqual(
    parseMangaPillChapters(seriesHtml).map((c) => [c.id, c.number]),
    [
      ["mp_100-10001000", "1"],
      ["mp_100-10002000", "2"],
    ],
  );
});

test("Flame Comics matcher handles exact title and altTitles safely", () => {
  const rows = [
    { series_id: 2, title: "Omniscient Reader's Viewpoint", altTitles: ["ORV"] },
    { series_id: 9, title: "Another Series", altTitles: [] },
  ];
  assert.equal(
    matchFlameSeries(rows, { title: { english: "ORV" } })?.series_id,
    2,
  );
  assert.equal(matchFlameSeries(rows, { title: { english: "Missing" } }), null);
});

test("extraReadingPages rejects invalid IDs before fetching", async () => {
  await assert.rejects(
    () => extraReadingPages("https://evil.example/image"),
    /Invalid chapter ID/,
  );
});

test("matchBook accepts both zh and zh-hk original languages for manhua", () => {
  const item = {
    anilistId: 999,
    title: { english: "Hong Kong Manhua" },
    mode: "manhua",
    year: 2022,
  };
  const book = {
    attributes: {
      title: { en: "Hong Kong Manhua" },
      originalLanguage: "zh-hk",
      year: 2022,
    },
  };
  assert.equal(matchBook(item, [book]), book);
});
