import { type Controls, type Course, type Diver, fall, jump, weekAt } from "./fall.js";

/** Steering is rounded to 1/64 before it reaches the fall, so a recording holds exactly what was played. */
const FINE = 64;
export const settle = (input: Controls): Controls => ({
  x: Math.round(Math.max(-1, Math.min(1, input.x)) * FINE) / FINE,
  z: Math.round(Math.max(-1, Math.min(1, input.z)) * FINE) / FINE,
});

/** Runs of [steps, x, z] in 64ths. A fall is a few thousand steps; most of them repeat. */
export type Tape = number[];
export class Recorder {
  tape: Tape = [];
  add(input: Controls) {
    const x = Math.round(input.x * FINE), z = Math.round(input.z * FINE), t = this.tape, n = t.length;
    if (n && t[n - 2] === x && t[n - 1] === z) t[n - 3]++;
    else t.push(1, x, z);
  }
}

export const MOST_STEPS = 60 * 240;

/** The same fall again from its tape, or nothing if the tape doesn't make a whole fall. */
export function replay(course: Course, tape: Tape): Diver | undefined {
  if (tape.length % 3 || tape.length > 30_000) return;
  const d = jump();
  let steps = 0;
  for (let i = 0; i < tape.length; i += 3) {
    const [count, x, z] = [tape[i], tape[i + 1], tape[i + 2]];
    if (!Number.isInteger(count) || count < 1 || ![x, z].every((v) => Number.isInteger(v) && Math.abs(v) <= FINE)) return;
    if ((steps += count) > MOST_STEPS) return;
    for (let k = 0; k < count; k++) {
      if (d.state !== "falling") return; // inputs after the end: not what the game records
      fall(d, { x: x / FINE, z: z / FINE }, course);
    }
  }
  return d.state === "falling" ? undefined : d;
}

/** What a board shows of a run. */
export type Run = { landed: boolean; week: number; close: number; stolen: number };
export const summary = (course: Course, d: Diver): Run => ({
  landed: d.state === "safe",
  week: Math.max(0, Math.min(course.year.weeks - 1, Math.floor(weekAt(d.depth)))),
  close: d.close,
  stolen: d.stolen.length,
});
/** Landing beats any crash; a crash further into the year beats an earlier one; then close calls. */
export const score = (r: Run) => (r.landed ? 1e9 : 0) + r.week * 1e5 + Math.min(r.close, 99_999);
