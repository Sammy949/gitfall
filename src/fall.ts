import { hypot, log, pow, sin } from "./exact.js";
import type { Day, Year } from "./year";

/** Metres. You fall along y; each week is one layer, its days shuffled across x. */
export const LANE = 9;
export const EDGE_X = 31;
export const EDGE_Z = 22;
export const LEAD = 190; // clear air after the jump
export const GAP = 70; // between weeks
export const CHUTE = 45; // the parachute opens this far below the last week
export const FLOOR = 330; // from the last week to the grass
export const BODY = 0.8; // half the width of a diver, kept a little kind
const CLOSE = 2.8;

/** Sliding blocks sway by (x, z) metres around their spot. */
export type Slide = { x: number; z: number; rate: number; phase: number };
export type Block = { day: Day; x: number; z: number; depth: number; half: number; tall: number; arrive: number; slide?: Slide };
/** Another skydiver. You gain on them, draw level at `time`, then leave them above. */
export type Other = { time: number; week: number; path: { t: number; x: number; z: number }[] };
export type Course = { year: Year; others: Other[]; blocks: Block[]; weeks: Block[][]; scale: number; length: number; ground: number; storm: number };
export type Controls = { x: number; z: number };
export type Diver = {
  x: number; z: number; depth: number; vx: number; vz: number; speed: number; time: number;
  close: number; spares: number; grace: number; stolen: number[]; broken: Block[]; state: "falling" | "hit" | "safe"; by?: Block;
};

export const STEP = 1 / 60;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const hash = (n: number) => {
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
};

/** The year starts calm and ends fast. */
export const CALM = 42, FAST = 72;
export const terminal = (depth: number, length: number) => CALM + (FAST - CALM) * clamp(depth / length, 0, 1);
/** How deep into the storm you are, 0 to 1. It gathers a week early and clears a week late. */
export function stormAt(course: Course, depth: number): number {
  if (course.storm < 0) return 0;
  const off = weekAt(depth) - course.storm, k = off < 0 ? clamp((off + 2.4) / 1.4, 0, 1) : clamp((1.9 - off) / 1.1, 0, 1);
  return k * k * (3 - 2 * k);
}
const gather = (speed: number, target: number, dt: number) => speed + clamp(target - speed, -20 * dt, 20 * dt);

/** Where a block is at a moment. */
export function blockAt(b: Block, time: number): { x: number; z: number } {
  if (!b.slide) return b;
  const s = sin(b.slide.rate * time + b.slide.phase);
  return { x: b.x + b.slide.x * s, z: b.z + b.slide.z * s };
}

export const CATCH = 3.6; // how near you must be to steal a spare
const GAIN = 12; // how fast you catch up with other skydivers
export const aheadBy = (o: Other, time: number) => GAIN * (o.time - time);
export function otherAt(o: Other, time: number): { x: number; z: number } {
  const next = o.path.findIndex((p) => p.t > time);
  if (next < 1) return next ? o.path[o.path.length - 1] : o.path[0];
  const a = o.path[next - 1], b = o.path[next];
  const k = clamp(((time - a.t) / (b.t - a.t) - 0.3) / 0.4, 0, 1), s = k * k * (3 - 2 * k);
  return { x: a.x + (b.x - a.x) * s, z: a.z + (b.z - a.z) * s };
}

export function buildCourse(year: Year, scale = 1): Course {
  const length = LEAD + (year.weeks - 1) * GAP;
  // Falling speed never depends on steering, so we know when each depth is reached.
  const clock: number[] = [];
  for (let depth = 0, speed = 12, time = 0; depth < length + 100; time += STEP) {
    speed = gather(speed, terminal(depth, length), STEP);
    for (const next = depth + speed * STEP; clock.length <= next; ) clock.push(time);
    depth += speed * STEP;
  }
  // Your busiest week arrives as a storm: every block in it slides.
  const sums = new Array<number>(year.weeks).fill(0);
  for (const d of year.days) if (d.week >= 8 && d.week < year.weeks - 2) sums[d.week] += d.count;
  const most = Math.max(...sums), storm = most > 6 ? sums.indexOf(most) : -1;
  const weeks: Block[][] = Array.from({ length: year.weeks }, () => []);
  for (const day of year.days) {
    if (!day.count) continue;
    const { week, row } = day;
    const weight = log(1 + day.count) / log(1 + year.max);
    // Neighbouring days never share a depth lane, so a full week still has holes.
    const lane = (row * (hash(week * 3 + 1) < 0.5 ? 2 : 3) + Math.floor(hash(week * 3 + 2) * 5)) % 5;
    // Without the shuffle, an empty weekend would be a safe column to hide in all year.
    const column = (row * (hash(week * 5 + 4) < 0.5 ? 1 : 3) + Math.floor(hash(week * 5 + 1) * 7)) % 7;
    const wobble = (k: number) => hash(week * 71 + row * 13 + k) - 0.5;
    const half = (2.3 + 5 * pow(weight, 1.3)) * scale;
    const block: Block = {
      day, half, tall: half * 1.5,
      x: (column - 3) * LANE + wobble(5) * 5,
      z: (lane - 2) * LANE + wobble(6) * 5,
      depth: LEAD + week * GAP + wobble(7) * 26, arrive: 0,
    };
    block.arrive = clock[Math.round(block.depth + block.tall)];
    // Everything holds still for two months, then more and more of the year starts sliding.
    const chance = week < 8 ? 0 : 0.18 + 0.3 * (week / year.weeks);
    if (week === storm || hash(week * 97 + row * 7 + 3) < chance || (week >= 8 && day.count === year.max && year.max > 1)) {
      const across = hash(week * 31 + row) < 0.65;
      const sway = 6 + 6 * hash(week * 17 + row * 5);
      const limit = across ? EDGE_X + 3 : EDGE_Z + 3;
      const spot = across ? "x" : "z";
      block[spot] = clamp(block[spot], sway - limit, limit - sway);
      const rate = 1.5 + 0.9 * hash(week * 41 + row * 11);
      block.slide = { x: across ? sway : 0, z: across ? 0 : sway, rate, phase: hash(week * 53 + row * 19) * 6.283 };
    }
    weeks[week].push(block);
  }
  return { year, others: [], weeks, blocks: weeks.flat(), scale, length, ground: length + FLOOR, storm };
}

export const jump = (): Diver => ({ x: 0, z: 0, depth: 0, vx: 0, vz: 0, speed: 12, time: 0, close: 0, spares: 0, grace: 0, stolen: [], broken: [], state: "falling" });
export const weekAt = (depth: number) => (depth - LEAD) / GAP;

/** Advance one step. Same inputs, same fall. */
export function fall(d: Diver, input: Controls, course: Course, dt = STEP): void {
  if (d.state !== "falling") return;
  let ix = clamp(input.x, -1, 1), iz = clamp(input.z, -1, 1);
  const size = hypot(ix, iz);
  if (size > 1) { ix /= size; iz /= size; }
  const grip = Math.min(1, dt * 5.5);
  d.vx += (ix * 27 - d.vx) * grip;
  d.vz += (iz * 27 - d.vz) * grip;
  d.x += d.vx * dt;
  d.z += d.vz * dt;
  if (Math.abs(d.x) > EDGE_X) { d.x = Math.sign(d.x) * EDGE_X; d.vx = 0; }
  if (Math.abs(d.z) > EDGE_Z) { d.z = Math.sign(d.z) * EDGE_Z; d.vz = 0; }

  d.speed = gather(d.speed, terminal(d.depth, course.length), dt);
  const from = d.depth;
  d.depth += d.speed * dt;
  d.time += dt;

  course.others.forEach((o, i) => {
    if (d.stolen.includes(i) || Math.abs(aheadBy(o, d.time)) > 6) return;
    const at = otherAt(o, d.time);
    if (hypot(at.x - d.x, at.z - d.z) < CATCH) { d.stolen = [...d.stolen, i]; d.spares++; }
  });

  const week = Math.round(weekAt(d.depth));
  for (let w = week - 1; w <= week + 1; w++) for (const b of course.weeks[w] ?? []) {
    const bottom = b.depth + b.tall * 2;
    if (d.depth < b.depth || from > bottom || d.broken.includes(b)) continue;
    const at = blockAt(b, d.time);
    const gap = Math.max(Math.abs(d.x - at.x), Math.abs(d.z - at.z)) - b.half - BODY;
    if (gap < 0) {
      if (d.time >= d.grace) {
        if (!d.spares) { d.state = "hit"; d.by = b; return; }
        d.spares--; d.grace = d.time + 0.7;
      }
      d.broken = [...d.broken, b]; // the spare chute takes the hit, and the block
      continue;
    }
    if (from <= bottom && d.depth > bottom && gap < CLOSE) d.close++;
  }
  if (d.depth > course.length + CHUTE) d.state = "safe";
}
