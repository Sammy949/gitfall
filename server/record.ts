import { buildCourse } from "../src/fall.js";
import { fairCourse, placeOthers } from "../src/fair.js";
import { type Run, type Tape, replay, score, summary } from "../src/replay.js";
import { MIN_DAYS, activeDays, buildYear } from "../src/year.js";
import { enabled } from "./auth.js";
import { calendarText, signedIn, verify } from "./sign.js";
import { redis } from "./store.js";

/**
 * Today's board for one person's year. A run is posted as its inputs; the server falls the same fall again
 * from them, so the board only ever holds what really happened.
 */
export type Claim = { calendar: { login: string; end: string; counts: number[]; receipt: string }; tape: Tape };
export type Entry = Run & { driver: string };
export type Board = { mine: Entry; rank: number; of: number; top: Entry[]; better: boolean; fall: string };
/** A posted run kept for its "Fall with me" link: the year exactly as played, and the inputs. */
export type Shared = { calendar: Claim["calendar"]; tape: Tape; driver: string; run: Run };

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const DAY = 86_400_000;
const KEEP = 9 * 86_400; // seconds a day's board is kept
const LINKS = 30 * 86_400; // and a "Fall with me" link
const ID = /^[A-Za-z0-9]{10}$/;
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"[b % 56]).join("");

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
  // A year with (almost) no commits has nothing to dodge, so every run on it would land.
  if (activeDays(c.counts) < MIN_DAYS) return json(422, { error: "There's almost nothing in that year to fall through, so it can't go on a board." });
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

    const fall = newId();
    const [before] = await redis(["ZSCORE", board, driver], ["SET", `fall:${fall}`, JSON.stringify({ calendar: c, tape: claim.tape, driver, run } satisfies Shared), "EX", LINKS]);
    const better = before === null || points > Number(before);
    if (better) await redis(["ZADD", board, points, driver], ["HSET", runs, driver, JSON.stringify(run)], ["EXPIRE", board, KEEP], ["EXPIRE", runs, KEEP]);
    const [rank, of, top] = (await redis(["ZREVRANK", board, driver], ["ZCARD", board], ["ZREVRANGE", board, 0, 4])) as [number, number, string[]];
    const details = (await redis(["HMGET", runs, ...top, driver]))[0] as (string | null)[];
    const entry = (name: string, at: number): Entry => ({ driver: name, ...(JSON.parse(details[at] ?? "null") ?? run) });
    return json(200, { mine: entry(driver, top.length), rank: rank + 1, of, top: top.map(entry), better, fall } satisfies Board);
  } catch (error) {
    console.error("record", error);
    return json(502, { error: "Couldn't post your run. Try again." });
  }
}

/** A "Fall with me" link: the year and the run behind it. */
export async function shared(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!ID.test(id)) return json(400, { error: "That isn't a Git Fall link." });
  try {
    const [kept] = await redis(["GET", `fall:${id}`]);
    if (typeof kept !== "string") return json(404, { error: "That fall has gone. Links last 30 days." });
    return new Response(kept, { status: 200, headers: { "content-type": "application/json", "cache-control": "public, max-age=3600, s-maxage=86400" } });
  } catch (error) {
    console.error("shared", error);
    return json(502, { error: "Couldn't open that fall. Try again." });
  }
}
