import { expect, test } from "bun:test";
import { buildCourse, fall, jump } from "../src/fall";
import { fairCourse, findRoute, follow, placeOthers, stopsFor } from "../src/fair";
import { Recorder, replay, score, settle, summary } from "../src/replay";
import { demoYear } from "../src/year";

const course = fairCourse(demoYear("holiday", new Date("2026-12-23T12:00:00Z")));

/** A fall as the game plays it: steering settled to 64ths, every step recorded. */
function played(wobble: number) {
  const route = findRoute(course, stopsFor(course.others))!;
  const d = jump(), tape = new Recorder();
  let n = 0;
  while (d.state === "falling") {
    const aim = follow(d, route), input = settle({ x: aim.x + Math.sin(n++ * wobble) * 0.3, z: aim.z });
    tape.add(input);
    fall(d, input, course);
  }
  return { d, tape: tape.tape };
}

test("a recorded fall replays to the same end", () => {
  for (const wobble of [0, 0.05, 0.31]) {
    const { d, tape } = played(wobble);
    const again = replay(course, tape)!;
    expect(again).toBeDefined();
    expect(summary(course, again)).toEqual(summary(course, d));
    expect([again.x, again.z, again.depth, again.time]).toEqual([d.x, d.z, d.depth, d.time]);
  }
});

test("a tape that doesn't make a whole fall is refused", () => {
  const { tape } = played(0);
  expect(replay(course, tape.slice(0, -3))).toBeUndefined(); // stops before the end
  expect(replay(course, [...tape, 5, 0, 0])).toBeUndefined(); // keeps going after it
  expect(replay(course, [1, 65, 0])).toBeUndefined(); // steering out of range
  expect(replay(course, [0.5, 0, 0])).toBeUndefined();
});

test("the server's course from a kept scale is the same course", () => {
  const rebuilt = buildCourse(course.year, course.scale);
  rebuilt.others = placeOthers(rebuilt);
  expect(JSON.stringify(rebuilt)).toBe(JSON.stringify(course));
});

test("landing beats crashing, later beats earlier, then close calls", () => {
  const a = score({ landed: true, week: 52, close: 0, stolen: 0 }), b = score({ landed: false, week: 51, close: 900, stolen: 3 });
  expect(a).toBeGreaterThan(b);
  expect(score({ landed: false, week: 30, close: 0, stolen: 0 })).toBeGreaterThan(score({ landed: false, week: 29, close: 99, stolen: 0 }));
  expect(score({ landed: true, week: 52, close: 4, stolen: 0 })).toBeGreaterThan(a);
});
