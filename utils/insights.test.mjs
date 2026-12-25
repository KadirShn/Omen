import assert from "node:assert/strict";
import { test } from "node:test";
import { buildInsights, formatDreamDate, formatScore, toDreamRecord } from "./insights.ts";

process.env.TZ = "Europe/Istanbul";
const now = new Date("2026-12-26T12:00:00+03:00");
let nextId = 0;
const dream = (createdAt, moodScore, primaryEmotion = "Huzur", symbols = []) => toDreamRecord(`d${nextId++}`, {
  createdAt: new Date(createdAt).toISOString(),
  dreamInputText: "rüya",
  aiAnalysis: { interpretation: "yorum", primaryEmotion, moodScore, symbols },
});

test("empty history gives empty insights with every bucket present", () => {
  for (const [period, buckets] of [[7, 7], [28, 4], [84, 12]]) {
    const insights = buildInsights([], period, now);
    assert.equal(insights.buckets.length, buckets);
    assert.deepEqual([insights.dreamCount, insights.averageMood, insights.moodChange], [0, null, null]);
    assert.deepEqual([insights.emotions, insights.symbols], [[], []]);
  }
});

test("a dream just after midnight belongs to the local day, not the UTC one", () => {
  const { buckets } = buildInsights([dream("2026-12-26T00:30:00+03:00", 8)], 7, now);
  assert.equal(buckets.at(-1).count, 1);
  assert.equal(buckets.at(-1).range, "26 Ara");
  assert.equal(buckets.at(-1).label, "Cmt");
  assert.equal(formatDreamDate("2026-12-25T21:30:00.000Z"), "26 Ara 2026");
});

test("window edges: the 7th day counts, the 8th moves to the previous window", () => {
  const insights = buildInsights([dream("2026-12-20T00:05:00+03:00", 4), dream("2026-12-19T23:55:00+03:00", 9)], 7, now);
  assert.equal(insights.dreamCount, 1);
  assert.equal(insights.buckets[0].average, 4);
});

test("weekly buckets average their dreams and leave empty weeks blank", () => {
  const { buckets } = buildInsights([
    dream("2026-12-26T08:00:00+03:00", 4), dream("2026-12-20T08:00:00+03:00", 7), dream("2026-12-05T08:00:00+03:00", 0),
  ], 28, now);
  assert.deepEqual(buckets.map((bucket) => bucket.average), [0, null, null, 5.5]);
  assert.equal(buckets[3].range, "20 Ara – 26 Ara");
  assert.equal(buckets[0].label, "29 Kas");
});

test("mood change needs at least two scored dreams on both sides", () => {
  const recent = [dream("2026-12-25T08:00:00+03:00", 8), dream("2026-12-24T08:00:00+03:00", 7)];
  const older = [dream("2026-12-18T08:00:00+03:00", 5), dream("2026-12-17T08:00:00+03:00", 6)];
  assert.equal(buildInsights([...recent, older[0]], 7, now).moodChange, null);
  assert.equal(buildInsights([...recent, ...older], 7, now).moodChange, 2);
});

test("emotions are grouped across spelling, case and compound answers", () => {
  const day = "2026-12-25T08:00:00+03:00";
  const { emotions } = buildInsights(
    ["Huzur", "huzur ", "HUZUR.", "Huzur ve merak", "Merak/kaygı", "İç huzuru", "iç huzuru (hafif)"].map((name) => dream(day, 5, name)), 7, now);
  assert.deepEqual(emotions, [{ name: "Huzur", count: 4 }, { name: "İç huzuru", count: 2 }, { name: "Merak", count: 1 }]);
});

test("rare emotions fold into Diğer without losing any dream", () => {
  const day = "2026-12-25T08:00:00+03:00";
  const names = ["A", "A", "B", "C", "D", "E", "F", "G"];
  const { emotions } = buildInsights(names.map((name) => dream(day, 5, name)), 7, now);
  assert.equal(emotions.length, 6);
  assert.deepEqual(emotions.at(-1), { name: "Diğer", count: 2 });
  assert.equal(emotions.reduce((sum, emotion) => sum + emotion.count, 0), names.length);
});

test("symbols count once per dream and keep the newest meaning", () => {
  const { symbols } = buildInsights([
    dream("2026-12-22T08:00:00+03:00", 5, "Huzur", [{ name: "deniz", meaning: "eski" }, { name: "Kapı", meaning: "geçiş" }]),
    dream("2026-12-25T08:00:00+03:00", 5, "Huzur", [{ name: "DENİZ", meaning: "yeni" }, { name: "Deniz", meaning: "tekrar" }]),
  ], 7, now);
  assert.deepEqual(symbols.map(({ name, count, meaning }) => [name, count, meaning]), [["Deniz", 2, "yeni"], ["Kapı", 1, "geçiş"]]);
  assert.equal(symbols[0].dreams.length, 2);
});

test("old, broken and future records do not break or skew the result", () => {
  const records = [
    toDreamRecord("a", {}),
    toDreamRecord("b", { createdAt: "bozuk", aiAnalysis: null }),
    toDreamRecord("c", { createdAt: "2026-12-25T08:00:00Z", aiAnalysis: { moodScore: 0, symbols: [null, { name: 3 }, "x"] } }),
    toDreamRecord("d", { createdAt: "2026-12-27T08:00:00Z", aiAnalysis: { moodScore: 40, primaryEmotion: "Umut" } }),
  ];
  const insights = buildInsights(records, 7, now);
  assert.equal(insights.dreamCount, 2);
  assert.equal(insights.averageMood, 10);
  assert.deepEqual(insights.symbols, []);
  assert.equal(formatDreamDate("bozuk"), "");
  assert.equal(formatScore(6.25), "6,3");
});
