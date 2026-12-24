import { BODY, type Block, type Controls, type Course, type Diver, EDGE_X, EDGE_Z, GAP, LEAD, type Other, STEP, aheadBy, blockAt, buildCourse, fall, jump, terminal, weekAt } from "./fall.js";
import { cos, hypot, sin } from "./exact.js";
import type { Year } from "./year";

const CELL = 2;
const NX = Math.floor(EDGE_X / CELL), NZ = Math.floor(EDGE_Z / CELL);

type Stop = { week: number; x: number; z: number };

/** A way through every week, by way of any stops, or nothing if the year cannot be survived. */
export function findRoute(course: Course, via: Stop[] = []): { x: number; z: number }[] | undefined {
  // A flat grid with a border wide enough that no move leaves the array. This is the hot loop of the tuning.
  const reach = 7;
  const wide = (NZ + reach) * 2 + 1, total = ((NX + reach) * 2 + 1) * wide;
  const key = (i: number, k: number) => (i + NX + reach) * wide + k + NZ + reach;
  // Moves nearest first, so a faster week just uses fewer of them.
  const all: { step: number; far: number }[] = [];
  for (let a = -reach; a <= reach; a++) for (let c = -reach; c <= reach; c++) if (a * a + c * c <= reach * reach) all.push({ step: a * wide + c, far: a * a + c * c });
  all.sort((a, b) => a.far - b.far);
  const step = Int32Array.from(all, (m) => m.step), price = Float64Array.from(all, (m) => m.far * 0.05);
  let cost = new Float64Array(total).fill(Infinity);
  cost[key(0, 0)] = 0;
  const from: Int32Array[] = [];
  for (const [w, week] of course.weeks.entries()) {
    const stop = via.find((v) => v.week === w);
    // Cautious: slower than you can really move.
    const able = Math.min(reach, Math.floor((GAP / terminal(LEAD + w * GAP, course.length) - 0.42) * 20 / CELL));
    const moves = all.filter((m) => m.far <= able * able).length;
    // A sliding block counts as everywhere it goes while you are level with it.
    const blocks: number[] = [];
    for (const b of week) for (const late of b.slide ? [-0.3, -0.15, 0, 0.15, 0.3] : [0]) {
      const at = blockAt(b, b.arrive + late);
      blocks.push(at.x, at.z, b.half + BODY);
    }
    const least = cost.reduce((a, b) => Math.min(a, b), Infinity);
    const next = new Float64Array(total).fill(Infinity), back = new Int32Array(total).fill(-1);
    for (let i = -NX; i <= NX; i++) for (let k = -NZ; k <= NZ; k++) {
      const x = i * CELL, z = k * CELL;
      let room = 9;
      for (let b = 0; b < blocks.length; b += 3) room = Math.min(room, Math.max(Math.abs(x - blocks[b]), Math.abs(z - blocks[b + 1])) - blocks[b + 2]);
      if (room < 0.9) continue;
      const here = key(i, k);
      let top = Infinity, source = -1;
      for (let m = 0; m < moves && least + price[m] < top; m++) {
        const score = cost[here + step[m]] + price[m];
        if (score < top) { top = score; source = here + step[m]; }
      }
      next[here] = top + (room < 3 ? 1 : 0) + (stop ? hypot(x - stop.x, z - stop.z) * 2 : 0);
      back[here] = source;
    }
    cost = next;
    from.push(back);
  }
  let at = 0;
  for (let i = 1; i < total; i++) if (cost[i] < cost[at]) at = i;
  if (cost[at] === Infinity) return;
  const route: { x: number; z: number }[] = [];
  for (let w = from.length - 1; w >= 0; w--) {
    route[w] = { x: (Math.floor(at / wide) - NX - reach) * CELL, z: ((at % wide) - NZ - reach) * CELL };
    at = from[w][at];
  }
  return route;
}

/** Hold still through a week, then cross to the next hole. */
export function follow(d: Diver, route: { x: number; z: number }[]): Controls {
  const target = route[Math.max(0, Math.min(route.length - 1, Math.ceil(weekAt(d.depth) - 0.42)))];
  return { x: (target.x - d.x) * 0.45, z: (target.z - d.z) * 0.45 };
}

export function guidedFall(course: Course, via: Stop[] = []): Diver | undefined {
  const route = findRoute(course, via);
  if (!route) return;
  const d = jump();
  while (d.state === "falling") fall(d, follow(d, route), course);
  return d;
}

/** An ordinary player: looks about a second and a half ahead, reacts late, misjudges edges. */
export function casualFall(course: Course, run: number, dt = 1 / 30): Diver {
  let seed = run * 7919 + 1;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const d = jump();
  const queue: Controls[] = Array.from({ length: Math.round(0.22 / dt) }, () => ({ x: 0, z: 0 }));
  let target = { x: 0, z: 0 }, next = 0;
  while (d.state === "falling") {
    if (d.time > next) {
      next = d.time + 0.22 + rand() * 0.25;
      const near: Block[] = [];
      const week = Math.floor(weekAt(d.depth));
      for (let w = Math.max(0, week); w <= week + 2; w++) for (const b of course.weeks[w] ?? [])
        if (b.depth + b.tall * 2 > d.depth && b.depth - d.depth < d.speed * 1.5) near.push(b);
      const slip = near.map((b) => (rand() - 0.5) * (b.slide ? 6 : 3)); // sliding ones are harder to judge
      const spots = near.map((b) => blockAt(b, b.arrive));
      let best = Infinity;
      for (let i = 0; i <= 24; i++) {
        const angle = (i % 8) * 0.785 + rand() * 0.3, far = i ? 5 * (1 + Math.floor((i - 1) / 8)) : 0;
        const x = d.x + cos(angle) * far, z = d.z + sin(angle) * far;
        if (Math.abs(x) > EDGE_X || Math.abs(z) > EDGE_Z) continue;
        let score = far * 0.05 + hypot(x, z) * 0.012;
        near.forEach((b, n) => {
          const gap = Math.max(Math.abs(x - spots[n].x), Math.abs(z - spots[n].z)) - b.half - BODY + slip[n];
          if (gap < 1.2) score += 12 / (0.3 + Math.max(0, b.depth - d.depth) / d.speed);
        });
        if (score < best) { best = score; target = { x, z }; }
      }
    }
    queue.push({ x: (target.x - d.x) * 0.3, z: (target.z - d.z) * 0.3 });
    fall(d, queue.shift()!, course, dt);
  }
  return d;
}

export const stopsFor = (others: Other[]): Stop[] => others.map((o) => ({ week: o.week, ...o.path.find((p) => p.t >= o.time)! }));

/** Up to three other skydivers, each threading the blocks, each one you can reach and still land. */
export function placeOthers(course: Course): Other[] {
  const mine: number[] = []; // your depth at each step
  const d = jump(), clear = { ...course, others: [], weeks: [] };
  while (d.state === "falling") { fall(d, { x: 0, z: 0 }, clear); mine.push(d.depth); }
  const room = (week: number, t: number, x: number, z: number) => {
    let r = 9;
    for (const b of course.weeks[week] ?? []) for (const late of b.slide ? [-0.4, -0.2, 0, 0.2, 0.4] : [0]) {
      const at = blockAt(b, t + late);
      r = Math.min(r, Math.max(Math.abs(x - at.x), Math.abs(z - at.z)) - b.half - BODY);
    }
    return r;
  };
  const cells: { x: number; z: number }[] = [];
  for (let x = -26; x <= 26; x += 2) for (let z = -18; z <= 18; z += 2) cells.push({ x, z });

  const others: Other[] = [];
  for (const [n, part] of [0.2, 0.46, 0.72].entries()) {
    const before = Math.round(course.weeks.length * part), week = before + 1;
    const time = mine.findIndex((depth) => weekAt(depth) >= before + 0.7) * STEP;
    const shell: Other = { time, week, path: [] };
    // When they pass each week on the way.
    const passes: { week: number; t: number }[] = [];
    for (let i = Math.max(0, Math.round((time - 12) / STEP)), last = -1; i < Math.min(mine.length, (time + 5) / STEP); i++) {
      const at = Math.floor(weekAt(mine[i] + aheadBy(shell, i * STEP)) - 0.15);
      if (last >= 0 && at > last) passes.push({ week: at, t: i * STEP });
      last = at;
    }
    const meet = passes.findIndex((p) => p.week === week);
    if (meet < 1) continue;
    const near = (from: { x: number; z: number }, p: { week: number; t: number }) =>
      cells.filter((c) => room(p.week, p.t, c.x, c.z) > 1).sort((a, b) => hypot(a.x - from.x, a.z - from.z) - hypot(b.x - from.x, b.z - from.z))[0] ?? from;
    // Away from the middle, so going for them costs you something.
    const spots = cells.filter((c) => hypot(c.x, c.z) > 10 && room(week, passes[meet].t, c.x, c.z) > 1.5 && room(week, time + 0.4, c.x, c.z) > 1.5);
    for (let go = 0; go < Math.min(8, spots.length); go++) {
      const spot = spots[(go * 37 + n * 53 + course.blocks.length) % spots.length];
      const path = passes.map((p) => ({ t: p.t, ...spot }));
      for (let i = meet - 2; i >= 0; i--) Object.assign(path[i], near(path[i + 1], passes[i]));
      for (let i = meet + 1; i < path.length; i++) Object.assign(path[i], near(path[i - 1], passes[i]));
      // Already lined up as you draw level, so there is time to read them.
      Object.assign(path[meet - 1], near(spot, passes[meet - 1]));
      const next = [...others, { time, week, path }];
      const run = guidedFall({ ...course, others: next }, stopsFor(next));
      if (run?.state === "safe" && run.stolen.length === next.length && !run.broken.length) { others.push(next[n] ?? next[next.length - 1]); break; }
    }
  }
  return others;
}

const HALF = 9; // of 18 simulated players

/** Size the blocks so about half of ordinary players survive, and a safe way through always exists. */
export function fairCourse(year: Year): Course {
  const passes = (scale: number) => {
    const course = buildCourse(year, scale);
    let safe = 0, hit = 0;
    for (let run = 0; safe < HALF && hit <= HALF; run++) casualFall(course, run, 1 / 20).state === "safe" ? safe++ : hit++;
    return safe >= HALF;
  };
  let low = 0.4, high = 1.7;
  if (passes(high)) low = high;
  else for (let i = 0; i < 5; i++) {
    const mid = (low + high) / 2;
    if (passes(mid)) low = mid; else high = mid;
  }
  // The search above is a quick guess from few falls. Check it on fresh ones and ease off if it came out too hard.
  for (let tries = 0; tries < 5 && low > 0.4; tries++) {
    const course = buildCourse(year, low);
    let safe = 0;
    for (let run = 0; run < 24; run++) if (casualFall(course, 500 + tries * 24 + run, 1 / 20).state === "safe") safe++;
    if (safe >= 11) break;
    low *= safe < 7 ? 0.86 : 0.93;
  }
  for (;; low *= 0.93) {
    const course = buildCourse(year, low);
    if (guidedFall(course)?.state === "safe") { course.others = placeOthers(course); return course; }
  }
}
