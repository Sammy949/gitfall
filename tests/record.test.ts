import { beforeAll, expect, test } from "bun:test";
import { fall, jump } from "../src/fall";
import { fairCourse, findRoute, follow, stopsFor } from "../src/fair";
import { Recorder, settle } from "../src/replay";
import { calendarText, sessionCookie, sign } from "../server/sign";
import { record, shared } from "../server/record";
import { buildYear } from "../src/year";
import { run } from "../server/dev-redis";

const realFetch = globalThis.fetch;
beforeAll(() => {
  Object.assign(process.env, { AUTH_SECRET: "test-secret", KV_REST_API_URL: "https://redis.test", KV_REST_API_TOKEN: "t", GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "s" });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (!String(url).startsWith("https://redis.test")) return realFetch(url, init);
    return Response.json((JSON.parse(String(init!.body)) as string[][]).map((c) => ({ result: run(c) })));
  }) as typeof fetch;
});

const end = new Date().toISOString().slice(0, 10);
const counts = Array.from({ length: 365 }, (_, i) => (i * 7919) % 11 > 6 ? (i % 5) + 1 : 0);
async function claim(driver: string, steer: "route" | "still", calendarOverride?: object) {
  const course = fairCourse(buildYear(counts, new Date(end)));
  const route = findRoute(course, stopsFor(course.others))!;
  const d = jump(), tape = new Recorder();
  while (d.state === "falling") { const input = settle(steer === "route" ? follow(d, route) : { x: 0, z: 0 }); tape.add(input); fall(d, input, course); }
  const calendar = { login: "Owner", end, counts, receipt: await sign(calendarText({ login: "Owner", end, counts })), ...calendarOverride };
  const cookie = (await sessionCookie(driver)).split(";")[0];
  const answer = await record(new Request("http://x/api/record", { method: "POST", headers: { cookie }, body: JSON.stringify({ calendar, tape: tape.tape }) }));
  return { status: answer.status, body: (await answer.json()) as any, state: d.state };
}

test("a real run is replayed, posted and ranked", async () => {
  const crash = await claim("alice", "still");
  expect(crash.state).toBe("hit");
  expect(crash.status).toBe(200);
  expect(crash.body).toMatchObject({ rank: 1, of: 1, better: true, mine: { driver: "alice", landed: false } });
  const landed = await claim("bob", "route");
  expect(landed.state).toBe("safe");
  expect(landed.body).toMatchObject({ rank: 1, of: 2, mine: { driver: "bob", landed: true } });
  expect(landed.body.top.map((e: { driver: string }) => e.driver)).toEqual(["bob", "alice"]);
  // A worse run doesn't replace your best.
  const again = await claim("bob", "still");
  expect(again.body).toMatchObject({ better: false, rank: 1, mine: { landed: true } });
  // Every posted run gets its own link, holding the year as played and the inputs.
  const link = await (await shared(new Request(`http://x/api/fall?id=${landed.body.fall}`))).json();
  expect(link).toMatchObject({ driver: "bob", run: { landed: true }, calendar: { login: "Owner", end } });
  expect(landed.body.fall).not.toBe(again.body.fall);
  expect((await shared(new Request("http://x/api/fall?id=nope"))).status).toBe(400);
  expect((await shared(new Request("http://x/api/fall?id=AAAAAAAAAA"))).status).toBe(404);
}, 60_000);

test("a year Git Fall didn't sign, or no sign-in, is refused", async () => {
  expect((await claim("eve", "route", { counts: counts.map(() => 0) })).status).toBe(400);
  const answer = await record(new Request("http://x/api/record", { method: "POST", body: "{}" }));
  expect(answer.status).toBe(401);
}, 60_000);

test("a year with no commits, or commits on only two days, can't go on a board", async () => {
  const cookie = (await sessionCookie("eve")).split(";")[0];
  for (const thin of [counts.map(() => 0), counts.map((_, i) => (i === 40 || i === 200 ? 3 : 0))]) {
    const calendar = { login: "Quiet", end, counts: thin, receipt: await sign(calendarText({ login: "Quiet", end, counts: thin })) };
    const answer = await record(new Request("http://x/api/record", { method: "POST", headers: { cookie }, body: JSON.stringify({ calendar, tape: [] }) }));
    expect(answer.status).toBe(422);
    expect(((await answer.json()) as { error: string }).error).toContain("almost nothing in that year");
  }
}, 60_000);
