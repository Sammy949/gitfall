import { buildCourse } from "../src/fall.js";
import { fairCourse, placeOthers } from "../src/fair.js";
import { type Run, type Tape, replay, score, summary } from "../src/replay.js";
import { buildYear } from "../src/year.js";
import { enabled } from "./auth.js";
import { calendarText, signedIn, verify } from "./sign.js";
import { redis } from "./store.js";

/**
 * Today's board for one person's year. A run is posted as its inputs; the server falls the same fall again
 * from them, so the board only ever holds what really happened.
 */
export type Claim = { calendar: { login: string; end: string; counts: number[]; receipt: string }; tape: Tape };
export type Entry = Run & { driver: string };
export type Board = { mine: Entry; rank: number; of: number; top: Entry[]; better: boolean };

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const DAY = 86_400_000;
const KEEP = 9 * 86_400; // seconds a day's board is kept

export async function record(request: Request): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "Use POST." });
  if (!enabled()) return json(503, { error: "Boards aren't set up here." });
  const driver = await signedIn(request);
  if (!driver) return json(401, { error: "Sign in with GitHub to post a run." });
  const text = await request.text();
  if (text.length > 400_000) return json(413, { error: "That run is too long to post." });
  let claim: Claim;
  try { claim = JSON.parse(text); } catch { return json(400, { error: "That isn't a run." }); }
  const c = claim?.calendar;
  if (!c || typeof c.login !== "string" || typeof c.end !== "string" || !Array.isArray(c.counts) || typeof c.receipt !== "string" || !Array.isArray(claim.tape))
    return json(400, { error: "That isn't a run." });
  if (!(await verify(calendarText(c), c.receipt))) return json(400, { error: "That year didn't come from Git Fall." });
  const end = Date.parse(c.end);
  if (!(Math.abs(Date.now() - end) < 3 * DAY)) return json(410, { error: "That year has moved on. Jump again to post." });

  try {
    const year = buildYear(c.counts, new Date(end));
    const owner = c.login.toLowerCase(), board = `board:${owner}:${c.end}`, runs = `runs:${owner}:${c.end}`, tuned = `scale:${c.receipt}`;
    // Tuning the year is the slow part (about a second), so its answer is kept for the day.
    const [kept] = await redis(["GET", tuned]);
    let course;
    if (typeof kept === "string") { course = buildCourse(year, Number(kept)); course.others = placeOthers(course); }
    else { course = fairCourse(year); await redis(["SET", tuned, course.scale, "EX", KEEP]); }
    const fell = replay(course, claim.tape);
    if (!fell) return json(422, { error: "That run didn't check out, so it wasn't posted." });
    const run = summary(course, fell), points = score(run);

    const [before] = await redis(["ZSCORE", board, driver]);
    const better = before === null || points > Number(before);
    if (better) await redis(["ZADD", board, points, driver], ["HSET", runs, driver, JSON.stringify(run)], ["EXPIRE", board, KEEP], ["EXPIRE", runs, KEEP]);
    const [rank, of, top] = (await redis(["ZREVRANK", board, driver], ["ZCARD", board], ["ZREVRANGE", board, 0, 4])) as [number, number, string[]];
    const details = (await redis(["HMGET", runs, ...top, driver]))[0] as (string | null)[];
    const entry = (name: string, at: number): Entry => ({ driver: name, ...(JSON.parse(details[at] ?? "null") ?? run) });
    return json(200, { mine: entry(driver, top.length), rank: rank + 1, of, top: top.map(entry), better } satisfies Board);
  } catch (error) {
    console.error("record", error);
    return json(502, { error: "Couldn't post your run. Try again." });
  }
}
