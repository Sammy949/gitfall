import { expect, test } from "bun:test";
import { CALM, CHUTE, FAST, FLOOR } from "../src/fall";
import { descend, TOUCH } from "../src/landing";

test("the landing touches down on time, never goes back up, and is fast until the end", () => {
  const drop = FLOOR - CHUTE - 1.5;
  for (const entry of [CALM, 60, FAST]) {
    let last = 0;
    for (let t = 0; t < TOUCH; t += 1 / 60) {
      const { fallen, speed } = descend(t, entry, drop);
      expect(fallen).toBeGreaterThanOrEqual(last);
      expect(Math.abs(fallen - last)).toBeLessThan(2.2);
      expect(speed).toBeGreaterThan(5);
      last = fallen;
    }
    expect(drop - descend(TOUCH - 1e-6, entry, drop).fallen).toBeCloseTo(0, 3);
    expect(descend(3, entry, drop).speed).toBeGreaterThan(80);
    expect(descend(9, entry, drop)).toEqual({ fallen: drop, speed: 0 });
  }
});
