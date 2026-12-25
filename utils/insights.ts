// Everything here is computed on the device from saved analyses; no AI calls.

export interface DreamRecord {
  id: string;
  createdAt: string;
  dream: string;
  interpretation: string;
  primaryEmotion: string;
  moodScore: number | null;
  symbols: { name: string; meaning: string }[];
}

/** Rolling windows in days: one week, four weeks and twelve weeks. */
export type InsightPeriod = 7 | 28 | 84;

export interface MoodBucket {
  label: string;
  range: string;
  average: number | null;
  count: number;
}

export interface SymbolInsight {
  name: string;
  count: number;
  meaning: string;
  dreams: { id: string; createdAt: string; dream: string }[];
}

export interface Insights {
  dreamCount: number;
  averageMood: number | null;
  /** Difference from the window before this one; null when either has too little data. */
  moodChange: number | null;
  buckets: MoodBucket[];
  emotions: { name: string; count: number }[];
  symbols: SymbolInsight[];
}

const DAY_MS = 86_400_000;
const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const WEEKDAYS = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
const MAX_EMOTIONS = 6;
const MIN_DREAMS_TO_COMPARE = 2;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function toDreamRecord(id: string, data: Record<string, unknown>): DreamRecord {
  const analysis = (data.aiAnalysis ?? {}) as Record<string, unknown>;
  const primaryEmotion = text(analysis.primaryEmotion);
  const score = analysis.moodScore;
  // Older app versions stored 0 when the backend sent no analysis details.
  const hasScore = typeof score === "number" && Number.isFinite(score) && (score !== 0 || primaryEmotion !== "");
  const symbols = Array.isArray(analysis.symbols) ? analysis.symbols : [];

  return {
    id,
    createdAt: text(data.createdAt),
    dream: text(data.dreamInputText),
    interpretation: text(analysis.interpretation),
    primaryEmotion,
    moodScore: hasScore ? Math.min(10, Math.max(0, score)) : null,
    symbols: symbols
      .map((symbol) => ({ name: text(symbol?.name), meaning: text(symbol?.meaning) }))
      .filter((symbol) => symbol.name),
  };
}

const formatDay = (date: Date) => `${date.getDate()} ${MONTHS[date.getMonth()]}`;

export function formatDreamDate(createdAt: string) {
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? "" : `${formatDay(date)} ${date.getFullYear()}`;
}

export const formatScore = (score: number) =>
  (Math.round(score * 10) / 10).toString().replace(".", ",");

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const average = (values: number[]) =>
  values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

const moods = (dreams: DreamRecord[]) =>
  dreams.flatMap((dream) => (dream.moodScore === null ? [] : [dream.moodScore]));

const capitalize = (value: string) => value.charAt(0).toLocaleUpperCase("tr-TR") + value.slice(1);

// The model answers in free text, so "deniz", "Deniz " and "DENİZ" must count as one.
const normalize = (value: string) =>
  value
    .replace(/\(.*?\)/g, " ")
    .replace(/["'“”.!]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("tr-TR");

// "Merak ve hafif kaygı" names two emotions; the first one is the dominant one.
const normalizeEmotion = (value: string) => normalize(normalize(value).split(/[,/&;]| ve | ile /)[0]);

function countEmotions(dreams: DreamRecord[]) {
  const counts = new Map<string, number>();
  for (const dream of dreams) {
    const emotion = normalizeEmotion(dream.primaryEmotion);
    if (emotion) counts.set(emotion, (counts.get(emotion) ?? 0) + 1);
  }
  const ranked = [...counts]
    .map(([name, count]) => ({ name: capitalize(name), count }))
    .sort((a, b) => b.count - a.count);
  if (ranked.length <= MAX_EMOTIONS) return ranked;

  const top = ranked.slice(0, MAX_EMOTIONS - 1);
  const rest = ranked.slice(MAX_EMOTIONS - 1).reduce((sum, emotion) => sum + emotion.count, 0);
  return [...top, { name: "Diğer", count: rest }];
}

function collectSymbols(newestFirst: DreamRecord[]) {
  const symbols = new Map<string, SymbolInsight>();
  for (const { id, createdAt, dream, symbols: found } of newestFirst) {
    const seen = new Set<string>();
    for (const { name, meaning } of found) {
      const key = normalize(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const entry = symbols.get(key) ?? { name: capitalize(key), count: 0, meaning: "", dreams: [] };
      entry.count += 1;
      entry.meaning ||= meaning;
      entry.dreams.push({ id, createdAt, dream });
      symbols.set(key, entry);
    }
  }
  // Sorting is stable, so equally frequent symbols stay newest first.
  return [...symbols.values()].sort((a, b) => b.count - a.count);
}

export function buildInsights(dreams: DreamRecord[], period: InsightPeriod, now = new Date()): Insights {
  const today = startOfDay(now);
  const dated = dreams
    .map((dream) => ({ dream, time: new Date(dream.createdAt).getTime() }))
    .filter(({ time }) => !Number.isNaN(time))
    .sort((a, b) => b.time - a.time)
    .map(({ dream, time }) => ({
      dream,
      // Rounded because a day is not always 24 hours; clamped in case the phone's clock is behind.
      daysAgo: Math.max(0, Math.round((today.getTime() - startOfDay(new Date(time)).getTime()) / DAY_MS)),
    }));
  const between = (from: number, to: number) =>
    dated.filter(({ daysAgo }) => daysAgo >= from && daysAgo < to).map(({ dream }) => dream);

  const current = between(0, period);
  const currentMoods = moods(current);
  const previousMoods = moods(between(period, period * 2));
  const averageMood = average(currentMoods);
  const previousAverage = average(previousMoods);
  const canCompare = Math.min(currentMoods.length, previousMoods.length) >= MIN_DREAMS_TO_COMPARE;

  const bucketDays = period === 7 ? 1 : 7;
  const buckets = Array.from({ length: period / bucketDays }, (_, index) => {
    const from = period - (index + 1) * bucketDays;
    const inBucket = between(from, from + bucketDays);
    const first = addDays(today, -(from + bucketDays - 1));
    const last = addDays(today, -from);
    return {
      label: bucketDays === 1 ? WEEKDAYS[first.getDay()] : formatDay(first),
      range: bucketDays === 1 ? formatDay(first) : `${formatDay(first)} – ${formatDay(last)}`,
      average: average(moods(inBucket)),
      count: inBucket.length,
    };
  });

  return {
    dreamCount: current.length,
    averageMood,
    moodChange: canCompare && averageMood !== null && previousAverage !== null
      ? Math.round((averageMood - previousAverage) * 10) / 10
      : null,
    buckets,
    emotions: countEmotions(current),
    symbols: collectSymbols(current),
  };
}
