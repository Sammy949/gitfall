/** One contribution year: 365 days ending today, laid out like GitHub's graph. */
export type Day = { date: Date; count: number; week: number; row: number };
export type Year = { days: Day[]; weeks: number; max: number; total: number };

export const DEMOS = ["steady", "holiday", "quiet", "nonstop"] as const;
export type Demo = (typeof DEMOS)[number];

const DAY = 86_400_000;

/** Fewer days with commits than this is close to an empty sky (1 or 2 blocks in a 70 s fall), so it isn't played or ranked. */
export const MIN_DAYS = 3;
export const activeDays = (counts: unknown[]) => counts.filter((n) => typeof n === "number" && n > 0).length;

export function buildYear(counts: number[], end: Date): Year {
  const last = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const first = last - (counts.length - 1) * DAY;
  const pad = new Date(first).getUTCDay();
  const days = counts.map((count, i) => ({
    date: new Date(first + i * DAY),
    count,
    week: Math.floor((i + pad) / 7),
    row: (i + pad) % 7,
  }));
  return {
    days,
    weeks: days[days.length - 1].week + 1,
    max: Math.max(0, ...counts),
    total: counts.reduce((a, b) => a + b, 0),
  };
}

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Made-up years, always the same for the same name. */
export function demoYear(name: Demo, end = new Date()): Year {
  const rand = random({ steady: 11, holiday: 23, quiet: 5, nonstop: 42 }[name]);
  const counts = Array.from({ length: 365 }, (_, i) => {
    const season = 0.5 + 0.5 * Math.sin(i / 23 + 1);
    const roll = rand();
    const size = rand();
    if (name === "nonstop") return 2 + Math.floor(size * size * 30);
    if (name === "quiet") return roll < 0.07 ? 1 + Math.floor(size * 4) : 0;
    if (name === "holiday" && i > 168 && i < 214) return 0;
    if (i === 262) return 41;
    const weekend = (i + 2) % 7 < 2;
    const chance = (weekend ? 0.16 : 0.52) * (0.45 + 0.8 * season);
    return roll < chance ? 1 + Math.floor(size * size * 16) : 0;
  });
  return buildYear(counts, end);
}
