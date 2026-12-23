import { expect, test } from "bun:test";
import { type Course, aheadBy, blockAt, buildCourse, fall, jump, otherAt, stormAt, terminal } from "../src/fall";
import { fairCourse as tune, guidedFall, stopsFor } from "../src/fair";
import { DEMOS, type Year, buildYear, demoYear } from "../src/year";

const END = new Date("2026-12-23T12:00:00Z");
// Tuning is the slow part, so each year is tuned once.
const tuned = new Map<string, Course>();
const fairCourse = (year: Year) => {
  const key = year.days.map((d) => d.count).join();
  if (!tuned.has(key)) tuned.set(key, tune(year));
  return tuned.get(key)!;
};
const fill = (f: (i: number) => number) => Array.from({ length: 365 }, (_, i) => f(i));

for (const name of DEMOS)
  test(`there is a way through the ${name} year`, () => {
    expect(guidedFall(fairCourse(demoYear(name, END)))?.state).toBe("safe");
  });

const odd: Record<string, number[]> = {
  empty: fill(() => 0), "one-day": fill((i) => (i === 200 ? 3 : 0)), "joined-late": fill((i) => (i > 300 ? 4 : 0)),
  "every-day": fill(() => 1), huge: fill((i) => (i % 3 ? 5000 : 1)), sundays: fill((i) => (i % 7 ? 0 : 2)),
};
for (const [name, counts] of Object.entries(odd))
  test(`there is a way through the ${name} year`, () => {
    expect(guidedFall(fairCourse(buildYear(counts, END)))?.state).toBe("safe");
  });

test("doing nothing gets you hit, and says by which day", () => {
  for (const name of ["steady", "holiday", "nonstop"] as const) {
    const course = fairCourse(demoYear(name, END));
    const d = jump();
    while (d.state === "falling") fall(d, { x: 0, z: 0 }, course);
    expect(d.state).toBe("hit");
    expect(d.by!.day.count).toBeGreaterThan(0);
  }
});

test("every commit day is one block and empty days are none", () => {
  const year = demoYear("steady", END);
  expect(buildCourse(year).blocks.length).toBe(year.days.filter((d) => d.count).length);
});

test("the same inputs give the same fall", () => {
  const course = buildCourse(demoYear("steady", END));
  const run = () => { const d = jump(); while (d.state === "falling") fall(d, { x: Math.sin(d.time), z: Math.cos(d.time * 1.7) }, course); return JSON.stringify(d); };
  expect(run()).toBe(run());
});

test("some blocks slide, none in the first two months, and none leave the drop", () => {
  const { blocks } = buildCourse(demoYear("steady", END));
  const movers = blocks.filter((b) => b.slide);
  expect(movers.length).toBeGreaterThan(20);
  expect(movers.every((b) => b.day.week >= 8)).toBe(true);
  for (const b of movers) for (let t = 0; t < 6; t += 0.1) {
    expect(Math.abs(blockAt(b, t).x)).toBeLessThanOrEqual(34.01);
    expect(Math.abs(blockAt(b, t).z)).toBeLessThanOrEqual(25.01);
  }
});

test("the warning is right about when you reach a block", () => {
  const course = buildCourse(demoYear("steady", END));
  const b = course.blocks.find((b) => b.slide && b.day.week > 40)!;
  const d = jump();
  course.weeks.forEach((w) => (w.length = 0));
  while (d.depth < b.depth + b.tall) fall(d, { x: 1, z: 0 }, course);
  expect(Math.abs(d.time - b.arrive)).toBeLessThan(0.05);
});

test("there is nowhere to hide: no spot is safe to hover in all year", () => {
  const weekdaysOnly = fill((i) => ([5, 6].includes(i % 7) ? 0 : i % 3 ? 3 : 0));
  for (const year of [demoYear("steady", END), demoYear("holiday", END), buildYear(weekdaysOnly, END)]) {
    const course = fairCourse(year);
    let safe = 0, spots = 0;
    for (let x = -31; x <= 31; x += 3.1) for (let z = -22; z <= 22; z += 2.2) {
      const d = jump();
      d.x = x; d.z = z;
      while (d.state === "falling") fall(d, { x: 0, z: 0 }, course, 1 / 30);
      spots++;
      if (d.state === "safe") safe++;
    }
    console.log("camping spots", safe, "of", spots);
    expect(safe / spots).toBeLessThan(0.02); // a lucky guess, not a strategy
  }
});

test("other skydivers can all be robbed in one fall, and they never touch a block", () => {
  for (const name of DEMOS) {
    const course = fairCourse(demoYear(name, END));
    expect(course.others.length).toBeGreaterThanOrEqual(2);
    const d = guidedFall(course, stopsFor(course.others))!;
    expect(d.state).toBe("safe");
    expect(d.spares).toBe(course.others.length);
    let clipped = 0;
    const me = jump();
    while (me.state === "falling") {
      fall(me, { x: 0, z: 0 }, { ...course, weeks: [], others: [] });
      for (const o of course.others) {
        const ahead = aheadBy(o, me.time);
        if (ahead > 130 || ahead < -45) continue;
        const depth = me.depth + ahead, at = otherAt(o, me.time);
        for (const b of course.blocks) if (depth > b.depth && depth < b.depth + b.tall * 2) {
          const spot = blockAt(b, me.time);
          if (Math.max(Math.abs(at.x - spot.x), Math.abs(at.z - spot.z)) < b.half) clipped++;
        }
      }
    }
    console.log(name, "others", course.others.length, "clipped steps", clipped);
    expect(clipped).toBe(0);
  }
});

test("a spare chute takes exactly one hit", () => {
  const course = buildCourse(demoYear("steady", END));
  const plain = jump(), lucky = jump();
  lucky.spares = 1;
  while (plain.state === "falling") fall(plain, { x: 0, z: 0 }, course);
  while (lucky.state === "falling") fall(lucky, { x: 0, z: 0 }, course);
  expect(plain.state).toBe("hit");
  expect(lucky.depth).toBeGreaterThan(plain.depth + 20);
  expect(lucky.broken[0]).toBe(plain.by!);
  expect(lucky.spares).toBe(0);
});

test("the busiest week is a storm where every block slides, and it passes", () => {
  const year = demoYear("steady", END), course = buildCourse(year);
  const sum = (w: number) => year.days.filter((d) => d.week === w).reduce((n, d) => n + d.count, 0);
  for (let w = 8; w < year.weeks - 2; w++) expect(sum(course.storm)).toBeGreaterThanOrEqual(sum(w));
  expect(course.weeks[course.storm].every((b) => b.slide)).toBe(true);
  const depth = course.weeks[course.storm][0].depth;
  expect(stormAt(course, depth)).toBeGreaterThan(0.9);
  expect(stormAt(course, depth - 400)).toBe(0);
  expect(stormAt(course, depth + 400)).toBe(0);
  expect(buildCourse(buildYear(fill(() => 0), END)).storm).toBe(-1);
});

test("the fall gets faster all year", () => {
  const { length } = buildCourse(demoYear("steady", END));
  expect(terminal(length, length)).toBeGreaterThan(terminal(0, length) * 1.5);
});
