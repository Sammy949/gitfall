import { CHUTE, type Block, type Controls, type Diver, type Course, STEP, aheadBy, blockAt, buildCourse, fall, jump, stormAt, weekAt } from "./fall";
import type { Calendar } from "../server/calendar";
import { findRoute, follow, placeOthers, stopsFor } from "./fair";
import { drawGraph, type Mark } from "./graph";
import { Sound } from "./sound";
import { Dial } from "./dial";
import { drawCard } from "./card";
import { descend, TOUCH } from "./landing";
import { loadModels } from "./models";
import { World } from "./world";
import { clearSky } from "./clear";
import { HOLD, LEAP } from "./intro";
import { DEMOS, MIN_DAYS, type Demo, type Year, activeDays, buildYear, demoYear } from "./year";
import { Recorder, replay, settle } from "./replay";
import type { Board, Entry, Shared } from "../server/record";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const query = new URLSearchParams(location.search);
const demoName = (DEMOS as readonly string[]).includes(query.get("year") ?? "") ? (query.get("year") as Demo) : "steady";
const touch = matchMedia("(pointer: coarse)").matches || (import.meta.env.DEV && location.search.includes("touch"));

// Analytics only on the real site: both values come from the deploy's environment, so local runs and forks send nothing.
const tracker = { url: import.meta.env.VITE_UMAMI_SCRIPT_URL as string | undefined, id: import.meta.env.VITE_UMAMI_WEBSITE_ID as string | undefined };
if (import.meta.env.PROD && tracker.url && tracker.id) {
  const tag = Object.assign(document.createElement("script"), { src: tracker.url, defer: true });
  tag.dataset.websiteId = tracker.id;
  document.head.append(tag);
}
const track = (event: string) => (window as { umami?: { track(e: string): void } }).umami?.track(event);
const sound = new Sound();

if (import.meta.env.DEV) window.addEventListener("unhandledrejection", (e) => { document.querySelector(".line")!.textContent = String(e.reason?.stack ?? e.reason).slice(0, 700); });
// ?still keeps the page "loading" until the scene has drawn, so a headless screenshot waits for it.
if (import.meta.env.DEV && query.has("still")) document.body.append(Object.assign(new Image(), { src: "/__wait" + location.search, hidden: true }));
// Years played before, with how the last fall went, kept in this browser so a tap jumps again. Your own comes first when signed in.
const PLAYED = "gitfall-played";
type Played = { login: string; at: number; landed?: boolean; close?: number; fell?: string };
let mine = ""; // the signed-in GitHub login
function played(): Played[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(PLAYED) ?? "[]");
    if (!Array.isArray(list)) return [];
    return list.map((p) => (typeof p === "string" ? { login: p, at: 0 } : p)).filter((p): p is Played => typeof p?.login === "string" && typeof p.at === "number").slice(0, 8);
  } catch { return []; }
}
function remember(login: string, result: Omit<Played, "login" | "at"> = {}) {
  const same = (p: Played) => p.login.toLowerCase() === login.toLowerCase();
  // Starting a jump keeps the last result until this one ends.
  const { login: _, at: __, ...last } = played().find(same) ?? { login, at: 0 };
  const list = [{ login, at: Date.now(), ...(Object.keys(result).length ? result : last) }, ...played().filter((p) => !same(p))].slice(0, 8);
  try { localStorage.setItem(PLAYED, JSON.stringify(list)); } catch { /* private mode: the list just isn't kept */ }
  listPlayed();
}
function ago(at: number) {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 30 ? `${days} days ago` : "a while ago";
}
function told(p: Played | undefined) {
  if (!p) return "Your year";
  const how = p.landed ? (p.close ? `Landed with ${p.close} close call${p.close === 1 ? "" : "s"}` : "Landed")
    : p.fell ? `Fell on ${new Date(p.fell).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}` : "Jumped";
  return p.at ? `${how}, ${ago(p.at)}` : how;
}
function listPlayed() {
  const list = played(), own = mine && !list.some((p) => p.login.toLowerCase() === mine.toLowerCase()) ? [{ login: mine, at: -1 } as Played] : [];
  const rows = [...own, ...list].sort((x, y) => Number(y.login.toLowerCase() === mine.toLowerCase()) - Number(x.login.toLowerCase() === mine.toLowerCase()));
  const box = $("recent");
  box.hidden = !rows.length || !$("clear").hidden; // the empty-year scene takes its place
  const head = document.createElement("h2");
  head.append("Jump again ", Object.assign(document.createElement("span"), { textContent: String(rows.length) }));
  const items = document.createElement("ul");
  items.append(...rows.map((p) => {
    const item = document.createElement("li"), button = document.createElement("button");
    button.type = "button";
    if (p.landed !== undefined) button.dataset.end = p.landed ? "landed" : "fell";
    const name = Object.assign(document.createElement("b"), { textContent: `@${p.login}` });
    const line = Object.assign(document.createElement("span"), { textContent: told(p.at === -1 ? undefined : p) });
    button.append(name, line);
    button.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M11 5l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    button.addEventListener("click", () => { $<HTMLInputElement>("name").value = p.login; $<HTMLFormElement>("who").requestSubmit(); });
    item.append(button);
    return item;
  }));
  box.replaceChildren(head, items);
  const edges = () => {
    items.classList.toggle("more-up", items.scrollTop > 2);
    items.classList.toggle("more-down", items.scrollTop + items.clientHeight < items.scrollHeight - 2);
  };
  items.addEventListener("scroll", edges, { passive: true });
  requestAnimationFrame(edges);
}
addEventListener("resize", () => $("recent").querySelector("ul")?.dispatchEvent(new Event("scroll")));
listPlayed();
// The page works while the art downloads: a press on either button is kept and answered as soon as it can be.
const early = new AbortController();
let pressed: HTMLElement | undefined;
const keep = (e: Event) => {
  e.preventDefault();
  if (e.type === "submit" && !$<HTMLInputElement>("name").value.trim()) { $("note").textContent = "Type a GitHub username first."; return; }
  pressed = e.currentTarget as HTMLElement;
  $("who").classList.add("busy"); $("note").textContent = "Warming up the plane...";
};
$("who").addEventListener("submit", keep, early);
$("demo").addEventListener("click", keep, early);
$<HTMLButtonElement>("go").disabled = $<HTMLButtonElement>("demo").disabled = false;
await Promise.all([loadModels(), document.fonts.load("20px GitFall"), document.fonts.load("20px Text")]).catch((error) => {
  early.abort(); $("who").classList.remove("busy");
  $<HTMLButtonElement>("go").disabled = $<HTMLButtonElement>("demo").disabled = true;
  $("note").textContent = "Couldn't load the game. Check your connection and reload.";
  throw error;
});
let world: World;
try {
  world = new World($<HTMLCanvasElement>("sky"));
} catch (error) {
  document.querySelector(".line")!.textContent = "Git Fall needs WebGL 2. Turn on hardware acceleration or try another browser.";
  $("who").remove(); $("demo").remove();
  throw error;
}
// Built once now, so nothing hitches when the real year arrives.
let course: Course = buildCourse(demoYear(demoName));
let year: Year = course.year;
world.setCourse(course);

type Screen = "title" | "scene" | "fall" | "end" | "paused";
let screen: Screen = "title";
let diver: Diver = jump();
let before = { ...diver };
let path: { x: number; depth: number }[] = [];
let marks: Mark[] = []; // spare chutes stolen and spent, for the graph
let spare = 0, stage = 0, canopy = 0, tumble = 0, after = 0, closeUntil = 0;
let passed = new Set<Block>();
let slowdown = 1;
let stretch = 0, calmUntil = 0; // slow motion left after a near miss, and when the next one may come
let entry = 62, opened = 0; // speed and depth when the chute opened
let scene = 0; // seconds into the plane scene
let ready = false; // the year is measured and built
let tuned = false; // with the same block sizes the server will use

function show(next: Screen) { screen = next; document.body.dataset.screen = next; }

const worker = new Worker(new URL("./tune.worker.ts", import.meta.url), { type: "module" });
worker.onmessage = (e: MessageEvent<Course>) => {
  course = e.data;
  tuned = true;
  year = course.year;
  world.setCourse(course);
  ready = true;
};
worker.onerror = () => { ready = true; }; // worst case: the blocks keep their plain sizes

/** Send the plane. The year is measured while it flies in. */
function board(next: Year, name: string, login = "") {
  sound.start();
  who = login;
  ready = tuned = false;
  course = buildCourse(next);
  year = next;
  if (import.meta.env.DEV && query.has("quick")) ready = true; // filming: keep the plain sizes
  else worker.postMessage(next);
  world.plane.name(name);
  scene = -0.45; // the letters let go first
  skipping = false;
  const page = $("title");
  if (screen === "title") { page.classList.add("leaving"); page.inert = true; if (frozen === undefined) setTimeout(() => page.classList.remove("leaving"), 1300); }
  show("scene");
  $("skip").focus({ preventScroll: true });
}
let skipping = false;
let who = ""; // the GitHub login being played, empty for a made-up year
let asking = 0;
async function ask(event: Event) {
  event.preventDefault();
  const input = $<HTMLInputElement>("name"), button = $<HTMLButtonElement>("go");
  const login = input.value.trim().replace(/^@/, "").replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").split("/")[0];
  const note = (text: string) => { $("note").textContent = text; };
  if (!login) { note("Type a GitHub username first."); return input.focus(); }
  // The year a link brought, exactly as it was played, so the friend's fall fits it.
  if (shared && login.toLowerCase() === shared.calendar.login.toLowerCase()) {
    ++asking; note("");
    board(buildYear(shared.calendar.counts, new Date(shared.calendar.end)), shared.calendar.login, shared.calendar.login);
    calendar = shared.calendar;
    remember(shared.calendar.login);
    return;
  }
  const turn = ++asking;
  button.disabled = true;
  $("who").classList.add("busy");
  note("Getting your year...");
  try {
    const answer = await fetch(`/api/calendar?user=${encodeURIComponent(login)}`, { signal: AbortSignal.timeout(30_000) });
    const body = (await answer.json()) as Calendar & { error?: string };
    if (turn !== asking || screen !== "title") return;
    if (!answer.ok) { note(body.error ?? "Couldn't reach GitHub. Try again."); return input.focus(); }
    note("");
    // No commits (or one or two days of them) means nothing to dodge: say so instead of an empty fall.
    if (activeDays(body.counts) < MIN_DAYS) return showClear(body.login, activeDays(body.counts));
    board(buildYear(body.counts, new Date(body.end)), body.login, body.login);
    calendar = body.receipt ? body : undefined;
    remember(body.login);
  } catch {
    if (turn === asking) note("Couldn't reach GitHub. Try again.");
  } finally {
    button.disabled = false;
    $("who").classList.remove("busy");
  }
}

function start() {
  sound.start(); sound.hush();
  track("jump");
  const first = screen === "scene";
  diver = jump(); before = { ...diver };
  tape = new Recorder();
  lastFall = "";
  const end = shared && calendar === shared.calendar && tuned ? replay(course, shared.tape) : undefined;
  ghost = end && { d: jump(), before: jump(), i: -3, left: 0, end };
  path = []; marks = []; passed = new Set();
  spare = canopy = tumble = after = closeUntil = 0;
  slowdown = 1; stretch = calmUntil = 0;
  stage = first ? 0 : 0.6; // the long look at the plane is for the first jump only
  keys.clear(); stick = undefined; thumb();
  world.cut();
  show("fall");
  (document.activeElement as HTMLElement | null)?.blur();
}

const longDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

let shown = { title: "", stats: [] as [number, string][] };

// Today's board for the year you fell through. Signing in only tells Git Fall your GitHub username.
let calendar: Calendar | undefined; // the real year being played, with the server's receipt for it
let tape = new Recorder();
let ended: Diver | undefined; // development: the fall as it stood the moment it ended
let posting: { calendar: Calendar; tape: number[] } | undefined;
let lastFall = ""; // the link id of the run just posted
let shared: Shared | undefined; // the fall a "Fall with me" link brought
/** That fall again, a step at a time beside yours. `end` is how it finishes. */
let ghost: { d: Diver; before: Diver; i: number; left: number; end: Diver } | undefined;
const signIn = { login: null as string | null, enabled: false };
const ordinal = (n: number) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
function setBoard(...parts: (string | Node)[]) { $("board").replaceChildren(...parts); }
function describe(e: Entry, year: Year) {
  if (e.landed) return e.close ? `landed with ${plural(e.close, "close call")}` : "landed";
  const day = year.days.find((d) => d.week === e.week)?.date;
  return day ? `fell in ${day.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })}` : "fell";
}
function offer() {
  const button = Object.assign(document.createElement("button"), { type: "button", textContent: "Sign in with GitHub to post this run" });
  button.addEventListener("click", startSignIn);
  setBoard(button);
}
function startSignIn() {
  track("sign-in");
  // A small window keeps the game where it is. Where windows are blocked, the whole page goes and comes back.
  const win = window.open("/api/auth/start?popup", "gitfall-sign-in", "popup,width=520,height=720");
  if (win) return setBoard("Finish signing in on GitHub...");
  if (posting) sessionStorage.setItem("gitfall-post", JSON.stringify(posting));
  location.href = "/api/auth/start";
}
/** Posts the run. Who leads goes in its own part, which upright phones leave out for room. */
async function post(out = (text: string, top = "") => setBoard(text, Object.assign(document.createElement("span"), { className: "top", textContent: top }))) {
  const run = posting;
  if (!run) return;
  posting = undefined;
  out("Posting your run...");
  try {
    const answer = await fetch("/api/record", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(run), signal: AbortSignal.timeout(30_000) });
    const body = (await answer.json()) as Board & { error?: string };
    if (answer.status === 401) { signIn.login = null; footer(); posting = run; return offer(); }
    if (!answer.ok) return out(body.error ?? "Couldn't post your run. Try again.");
    track("posted");
    lastFall = body.fall;
    const whose = run.calendar.login.toLowerCase() === signIn.login?.toLowerCase() ? "your year" : `@${run.calendar.login}'s year`;
    const text = body.of === 1 ? `First on today's board for ${whose}.`
      : body.better ? `${ordinal(body.rank)} of ${body.of} today on ${whose}.` : `Your best today is still ${ordinal(body.rank)} of ${body.of} on ${whose}.`;
    out(text, body.rank > 1 ? ` Top: @${body.top[0].driver}, ${describe(body.top[0], buildYear(run.calendar.counts, new Date(run.calendar.end)))}.` : "");
  } catch {
    posting = run;
    out("Couldn't post your run. Try again.");
  }
}
function footer() {
  const out = $<HTMLButtonElement>("out");
  out.hidden = !signIn.login;
  out.querySelector("span")!.textContent = `@${signIn.login ?? ""}`;
  mine = signIn.login ?? ""; listPlayed();
}
// The sign-in window reports back through storage, then closes.
window.addEventListener("storage", (e) => {
  if (e.key !== "gitfall-sign-in" || !e.newValue) return;
  const { login, error } = JSON.parse(e.newValue) as { login: string | null; error: string | null };
  if (login) { signIn.login = login; footer(); if (posting && screen === "end") post(); }
  else if (screen === "end") { setBoard(error ?? "Couldn't sign in."); }
});
$("out").addEventListener("click", async () => {
  await fetch("/api/auth/out", { method: "POST" }).catch(() => {});
  signIn.login = null; footer();
});
fetch("/api/auth/me").then((r) => (r.ok ? r.json() : undefined)).then((me?: { login: string | null; enabled: boolean }) => {
  if (!me) return;
  Object.assign(signIn, me); footer();
  // Back from a full-page sign-in with a run to post.
  const kept = sessionStorage.getItem("gitfall-post");
  sessionStorage.removeItem("gitfall-post");
  if (kept && me.login && screen === "title") { posting = JSON.parse(kept); post((text, top = "") => { $("note").textContent = text + top; }); }
}).catch(() => {});

/** Your fall as a picture: into the phone's share sheet, or saved where there is none. */
async function share() {
  track("share");
  const label = $("share").querySelector("span")!;
  const card = drawCard(world.still(), { ...shown, year, path, end: diver.state === "hit" ? "hit" : "safe", by: diver.by?.day, marks, who, site: location.host });
  const blob = await new Promise<Blob | null>((done) => card.toBlob(done, "image/png"));
  if (!blob) return;
  const by = diver.by?.day;
  const text = (by ? `${longDate(by.date)} took me out in Git Fall.` : "I touched grass in Git Fall.") + (lastFall ? " Fall with me:" : "");
  const link = location.origin + (lastFall ? `/?fall=${lastFall}` : who ? `/?u=${encodeURIComponent(who)}` : "");
  const file = new File([blob], `gitfall${who ? "-" + who : ""}.png`, { type: "image/png" });
  try {
    // Phones get their share sheet. Laptops have one too (Windows), but there the link is what people want, so it's copied.
    if (touch && navigator.canShare?.({ files: [file] })) return void (await navigator.share({ files: [file], text: `${text} ${link}` }));
  } catch (error) {
    if ((error as Error).name === "AbortError") return; // closed the share sheet
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  const copied = await navigator.clipboard?.writeText(`${text} ${link}`).then(() => true, () => false); // the words too, for pasting under it
  label.textContent = copied ? "Link copied" : "Saved";
  if (!copied && lastFall) window.prompt("Copy your link", link); // where the clipboard is blocked, the link is never lost
}

function finish() {
  const by = diver.by?.day;
  $("result").textContent = by ? `${longDate(by.date)} took you out` : "You touched grass";
  const theirs = ghost && shared ? `@${shared.driver} ${ghost.end.by ? `fell on ${longDate(ghost.end.by.day.date)}` : "landed"}.` : "";
  $("detail").textContent = [by ? `${plural(by.count, "commit")}, right in the face.` : "", theirs].filter(Boolean).join(" ");
  const dodged = by ? Math.max(0, passed.size - 1 - diver.broken.length) : course.blocks.length - diver.broken.length;
  const stats: [number, string][] = [[dodged, "dodged"], [diver.stolen.length, diver.stolen.length === 1 ? "chute stolen" : "chutes stolen"], [diver.close, diver.close === 1 ? "close call" : "close calls"]];
  $("stats").replaceChildren(...stats.filter(([n], i) => n || !i).map(([n, label], i) => {
    const tile = document.createElement("li"), big = document.createElement("b");
    tile.style.setProperty("--i", String(i));
    big.textContent = String(n); tile.append(big, ` ${label}`);
    return tile;
  }));
  $("end").classList.toggle("landed", !by);
  if (who) remember(who, by ? { landed: false, fell: by.date.toISOString(), close: diver.close } : { landed: true, close: diver.close });
  shown = { title: $("result").textContent!, stats: stats.filter(([n], i) => n || !i) };
  $("share").querySelector("span")!.textContent = "Share";
  show("end");
  $("result").focus({ preventScroll: true });
  posting = calendar && tuned && signIn.enabled ? { calendar, tape: tape.tape } : undefined;
  if (posting) signIn.login ? post() : offer();
  else $("board").replaceChildren();
}

// Arrows or WASD, or drag anywhere.
const keys = new Set<string>();
/** One thumb. Drag it to steer any way; hold it still on one half of the screen to steer to that side. */
let stick: { id: number; x: number; y: number; dx: number; dy: number; from: number; to: number; at: number; moved: boolean } | undefined;
const HOLD_AFTER = 130; // ms of keeping still before a touch counts as holding a side
const holdingSide = () => !!stick && !stick.moved && performance.now() - stick.at > HOLD_AFTER;
let pilot: { x: number; z: number }[] | undefined;
const held = (...codes: string[]) => (codes.some((c) => keys.has(c)) ? 1 : 0);
function controls(): Controls {
  if (pilot) return follow(diver, pilot);
  const x = held("ArrowRight", "KeyD") - held("ArrowLeft", "KeyA");
  const z = held("ArrowDown", "KeyS") - held("ArrowUp", "KeyW");
  if (x || z || !stick) return { x, z };
  if (holdingSide()) return { x: stick.from < innerWidth / 2 ? -1 : 1, z: 0 };
  const ease = (v: number) => (Math.abs(v) < 5 ? 0 : v / 55);
  return { x: ease(stick.dx), z: ease(stick.dy) };
}
window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.repeat || screen === "title") return; // the username box gets every key
  if (e.code.startsWith("Arrow")) e.preventDefault();
  if (e.code === "KeyM") toggleSound();
  else if (e.code === "KeyR" && (screen === "end" || screen === "fall")) start();
  else if ((e.code === "Space" || e.code === "Enter") && screen === "end" && document.activeElement === $("result")) { e.preventDefault(); start(); }
  else if (e.code === "Escape" || e.code === "KeyP") screen === "fall" ? pause() : screen === "paused" && resume();
  else keys.add(e.code);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("pointerdown", (e) => {
  if (screen !== "fall" || stick || (e.target as Element).closest("button")) return;
  stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, from: e.clientX, to: e.clientY, at: performance.now(), moved: false };
  if (e.pointerType !== "mouse") thumb();
});
window.addEventListener("pointermove", (e) => {
  if (stick?.id !== e.pointerId) return;
  if (Math.hypot(e.clientX - stick.from, e.clientY - stick.to) > 10) stick.moved = true;
  stick.dx = e.clientX - stick.x; stick.dy = e.clientY - stick.y;
  // The centre trails your thumb, so changing direction is instant.
  const far = Math.hypot(stick.dx, stick.dy);
  if (far > 60) { stick.x += stick.dx * (1 - 60 / far); stick.y += stick.dy * (1 - 60 / far); }
  if (e.pointerType !== "mouse") thumb();
});
for (const type of ["pointerup", "pointercancel"] as const)
  window.addEventListener(type, (e) => { if (stick?.id === e.pointerId) { stick = undefined; thumb(); } });

function pause() { show("paused"); keys.clear(); stick = undefined; thumb(); $("resume").focus(); }
/** Shows where the thumb went down and how far it is pushing. */
function thumb() {
  const ring = $("thumb");
  const show = !!stick && touch;
  ring.classList.toggle("on", show);
  ring.classList.toggle("ghost", !stick && touch && screen === "fall" && diver.state === "falling" && diver.time < 3.2);
  if (!show || !stick) return;
  const hold = holdingSide(), far = Math.max(1, Math.hypot(stick.dx, stick.dy) / 60);
  ring.style.transform = `translate(${stick.x}px, ${stick.y}px)`;
  const knob = ring.firstElementChild as HTMLElement;
  knob.style.transform = hold ? `translate(${stick.from < innerWidth / 2 ? -44 : 44}px, 0)` : `translate(${stick.dx / far}px, ${stick.dy / far}px)`;
}
/** A knock in the hand, on phones that can. It follows the sound button. */
function buzz(pattern: number | number[]) { if (touch && !sound.muted) navigator.vibrate?.(pattern); }
function resume() { show("fall"); $("resume").blur(); }
function toggleSound() { sound.mute(!sound.muted); $("mute").setAttribute("aria-pressed", String(!sound.muted)); }
$("who").addEventListener("submit", ask);
if (query.get("u")) $<HTMLInputElement>("name").value = query.get("u")!.slice(0, 39);
// A "Fall with me" link: their year, with their fall beside yours.
if (query.get("fall")) fetch(`/api/fall?id=${encodeURIComponent(query.get("fall")!)}`).then(async (r) => {
  const body = (await r.json()) as Shared & { error?: string };
  if (!r.ok) { $("note").textContent = body.error ?? "Couldn't open that fall."; return; }
  shared = body;
  track("fall link");
  $<HTMLInputElement>("name").value = body.calendar.login;
  const whose = body.calendar.login.toLowerCase() === body.driver.toLowerCase() ? "their" : `@${body.calendar.login}'s`;
  $("note").textContent = `Fall with @${body.driver} through ${whose} year.`;
}).catch(() => { $("note").textContent = "Couldn't open that fall."; });
// A year with no commits gets its own little scene in place of the list.
let sky: ReturnType<typeof clearSky> | undefined;
function showClear(login: string, days = 0) {
  const own = login.toLowerCase() === mine.toLowerCase();
  const few = days === 1 ? "one day" : `${days} days`;
  $("clear-head").textContent = own ? "Clear skies over your year" : `Clear skies over @${login}`;
  $("clear-why").textContent = (own
    ? days ? `You only have public commits on ${few} in the last year, so there's almost nothing to fall through.` : "No public commits in the last year, so there's nothing to fall through."
    : days ? `@${login} only has public commits on ${few} in the last year, so there's almost nothing to fall through.` : `@${login} has no public commits in the last year, so there's nothing to fall through.`)
    + (own ? " Private work counts if you turn on private contributions in your GitHub profile." : "");
  $("clear").hidden = false; $("recent").hidden = true; $("demo").hidden = true;
  (sky ??= clearSky($("clear").querySelector("canvas")!)).show();
}
function hideClear() {
  if ($("clear").hidden) return;
  $("clear").hidden = true; $("demo").hidden = false; sky?.hide();
  listPlayed();
}
$("name").addEventListener("input", hideClear);
$("clear-go").addEventListener("click", () => { hideClear(); $("demo").click(); });
$("demo").addEventListener("click", () => { hideClear(); asking++; calendar = undefined; $("note").textContent = ""; board(demoYear(demoName), "Git Fall"); });
$("skip").addEventListener("click", () => { skipping = true; });
$("other").addEventListener("click", () => { $("title").classList.remove("leaving"); $("title").inert = false; show("title"); $<HTMLInputElement>("name").select(); });
$("again").addEventListener("click", start);
$("share").addEventListener("click", share);
for (const link of document.querySelectorAll("[data-star]")) link.addEventListener("click", () => track("star"));
$("stop").addEventListener("click", () => { if (screen === "fall" && diver.state === "falling") pause(); });
$("resume").addEventListener("click", resume);
$("mute").addEventListener("click", () => { toggleSound(); $("mute").blur(); });
window.addEventListener("blur", () => keys.clear());
document.addEventListener("visibilitychange", () => { if (document.hidden && screen === "fall") pause(); });
early.abort();
$("who").classList.remove("busy"); $("note").textContent = "";
queueMicrotask(() => { // once the rest of this file has run
  if (pressed?.id === "who") $<HTMLFormElement>("who").requestSubmit();
  else pressed?.click();
});

const write = (id: string, text: string) => { const el = $(id); if (el.textContent !== text) el.textContent = text; };
let shout = "", robbed = false, packs = "";
const dial = new Dial($("dial"));
let dialled: Year | undefined;
const PACK = `<svg class="?" viewBox="0 0 34 40"><path class="strap" d="M9 7c0-6 16-6 16 0"/><rect x="3" y="6" width="28" height="31" rx="8"/><path class="flap" d="M3 21h28"/><path class="buckle" d="M12 16h10v10H12z"/></svg>`;
function hud() {
  if (dialled !== year) dial.set((dialled = year));
  if (touch) thumb();
  // Only explained until you have done it once.
  const chance = !robbed && course.others.some((o) => { const ahead = aheadBy(o, diver.time); return ahead > 0 && ahead < 95; });
  dial.turn((weekAt(diver.depth) + 0.5) / year.weeks);
  write("hint", diver.time < 3.2 ? (touch ? "Drag, or hold a side" : "Steer with the arrow keys or WASD") : diver.time < 6 ? "Red means it will hit you" : chance ? "Catch them. Steal their spare chute." : "");
  const slots = Math.max(diver.spares, course.others.length);
  if (packs !== `${diver.spares}/${slots}`) {
    packs = `${diver.spares}/${slots}`;
    $("spares").innerHTML = Array.from({ length: slots }, (_, i) => PACK.replace("?", i < diver.spares ? "full" : "")).join("");
    $("spares").setAttribute("aria-label", diver.spares ? plural(diver.spares, "spare chute") : "No spare chutes");
  }
  write("close", diver.time < closeUntil ? shout : "");
  $("close").classList.toggle("on", diver.time < closeUntil && diver.state === "falling");
}

function step() {
  before = { ...diver };
  const { close, spares, stolen, broken } = diver;
  const input = settle(controls());
  if (diver.state === "falling") tape.add(input);
  fall(diver, input, course);
  if (import.meta.env.DEV && diver.state !== "falling" && before.state === "falling") ended = { ...diver };
  if (ghost && ghost.d.state === "falling") {
    const t = shared!.tape;
    while (!ghost.left) { ghost.i += 3; ghost.left = t[ghost.i]; }
    ghost.left--;
    ghost.before = { ...ghost.d };
    fall(ghost.d, { x: t[ghost.i + 1] / 64, z: t[ghost.i + 2] / 64 }, course);
    if ((ghost.d.state as Diver["state"]) === "hit") { shout = `@${shared!.driver} is out!`; closeUntil = diver.time + 1.2; }
  }
  for (let w = Math.floor(weekAt(diver.depth)) - 1; w <= weekAt(diver.depth) + 1; w++) for (const b of course.weeks[w] ?? []) {
    if (passed.has(b) || diver.depth < b.depth) continue;
    passed.add(b);
    const spot = blockAt(b, diver.time);
    const gap = Math.hypot(spot.x - diver.x, spot.z - diver.z) - b.half;
    sound.pass((spot.x - diver.x) / 14, Math.max(0, 0.9 - gap / 22));
  }
  if (diver.close > close) { shout = "Close!"; closeUntil = diver.time + 0.6; brush(); buzz(18); }
  const depths = [before.depth, diver.depth].map((d) => weekAt(d) - course.storm);
  if (course.storm >= 0 && depths[0] < -1.7 && depths[1] >= -1.7) {
    shout = `Busiest week: ${plural(course.weeks[course.storm].reduce((n, b) => n + b.day.count, 0), "commit")}!`;
    closeUntil = diver.time + 1.5; sound.thunder();
  }
  if (diver.stolen !== stolen) { marks.push({ saved: false, x: diver.x, depth: diver.depth }); shout = "Got their spare!"; closeUntil = diver.time + 1.1; robbed = true; sound.zip(); buzz([25, 40, 25]); }
  if (diver.spares < spares && diver.broken !== broken) { marks.push({ saved: true, x: diver.x, depth: diver.depth }); shout = "Spare chute saved you!"; closeUntil = diver.time + 1.3; sound.thud(); sound.snap(); buzz([70, 40, 40]); world.jolt(before.x - diver.x || 1, before.z - diver.z, 1.8); }
  if (path.length === 0 || diver.depth - path[path.length - 1].depth > 9) path.push({ x: diver.x, depth: diver.depth });
  if (diver.state === "hit") { track("hit"); path.push({ x: diver.x, depth: diver.depth }); sound.thud(); buzz(160); slowdown = 0.16; }
  if (diver.state === "safe") { entry = diver.speed; opened = diver.depth; sound.snap(); buzz(60); }
}

/** A block just missed you: it shoves you, and time stretches for a moment. */
function brush() {
  const week = Math.round(weekAt(diver.depth));
  let from: { x: number; z: number } | undefined, least = Infinity;
  for (let w = week - 1; w <= week + 1; w++) for (const b of course.weeks[w] ?? []) {
    if (Math.abs(b.depth + b.tall * 2 - diver.depth) > 3) continue;
    const at = blockAt(b, diver.time), gap = Math.max(Math.abs(at.x - diver.x), Math.abs(at.z - diver.z)) - b.half;
    if (gap < least) { least = gap; from = at; }
  }
  if (from) world.jolt(diver.x - from.x, diver.z - from.z);
  if (diver.time > calmUntil && !world.reduced) { stretch = 0.34; calmUntil = diver.time + 1.1; }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
let holding = false;
// ?freeze=0.3 holds the jump at one moment, page and sky together.
const frozen = import.meta.env.DEV && query.has("freeze") ? Number(query.get("freeze")) : undefined;
let last = performance.now();
function frame(now: number) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); // the first frame can be stamped before we started
  last = now;
  const moving = screen !== "paused";
  if (screen === "scene" && frozen !== undefined) {
    scene = frozen;
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = (frozen + 0.45) * 1000; }
  } else if (screen === "scene") {
    // Wait at the open door if the year is still being measured.
    scene = ready ? (skipping ? Math.max(scene, 7.2) : scene) + dt : Math.min(HOLD, scene + dt);
    if (scene >= LEAP) start();
  }
  if (holding) {
    // A still, for looking at one moment.
  } else if (screen === "fall" && diver.state === "falling") {
    stage = Math.min(1, stage + dt / 1.7);
    stretch = Math.max(0, stretch - dt);
    spare += dt * (1 - 0.72 * Math.min(1, stretch / 0.2)); // eases back to full speed
    while (spare >= STEP && diver.state === "falling") { spare -= STEP; step(); }
  } else if (moving && diver.state === "hit") {
    // Bounce off in slow motion, then drop away.
    after += dt;
    slowdown = Math.min(1, slowdown + dt * 0.25);
    tumble += dt * slowdown * 1.3;
    before = { ...diver };
    diver.depth += dt * slowdown * (after < 0.7 ? -9 : 14);
    const away = blockAt(diver.by!, diver.time);
    diver.x += Math.sign(diver.x - away.x || 1) * dt * slowdown * 9;
    diver.z += Math.sign(diver.z - away.z || 1) * dt * slowdown * 5;
    before = { ...diver };
    if (after > 1.25 && screen === "fall") finish();
  } else if (moving && diver.state === "safe") {
    after += dt;
    canopy = Math.min(1, canopy + dt / 0.55);
    const { fallen, speed } = descend(after, entry, course.ground - 1.5 - opened);
    diver.depth = opened + fallen; diver.speed = speed;
    diver.x *= Math.exp(-dt * 1.2); diver.z *= Math.exp(-dt * 1.2);
    diver.vx *= Math.exp(-dt * 3); diver.vz *= Math.exp(-dt * 3);
    before = { ...diver };
    if (after >= TOUCH && screen === "fall") { sound.land(); buzz([110, 50, 30]); track("landed"); finish(); }
  }
  const t = screen === "fall" && diver.state === "falling" ? spare / STEP : 1;
  const view: Diver = { ...diver, x: mix(before.x, diver.x, t), z: mix(before.z, diver.z, t), depth: mix(before.depth, diver.depth, t), time: mix(before.time, diver.time, t) };
  if (screen !== "title") world.render(view, { now: now / 1000, dt: moving ? dt : 0, scene: screen === "scene" ? scene : undefined, friend: screen === "scene" && shared && calendar === shared.calendar ? shared.driver : undefined, mist: screen === "scene" ? 1 - Math.max(0, Math.min(1, (scene + 0.3) / 1.7)) : 0, stage, canopy, under: after, tumble, input: screen === "fall" ? controls() : { x: 0, z: 0 } });
  const g = ghost && screen === "fall" && diver.state === "falling" && ghost.d.state === "falling" ? ghost : undefined;
  world.ghost(g && { ...g.d, x: mix(g.before.x, g.d.x, t), z: mix(g.before.z, g.d.z, t), depth: view.depth }, shared?.driver ?? "", now / 1000, { x: (g?.d.vx ?? 0) / 27, z: (g?.d.vz ?? 0) / 27 });
  sound.air(screen === "scene" ? 0.12 + Math.min(1, Math.max(0, scene - 2.7)) * 0.13 : screen === "fall" ? (diver.state === "hit" ? 0.1 : Math.min(1.6, (diver.speed / 72) ** 2) * (1 + 0.5 * stormAt(course, diver.depth))) : 0);
  if (screen === "fall") hud();
  drawGraph($<HTMLCanvasElement>("graph"), year, path, diver.state === "falling" ? undefined : diver.state, diver.by?.day, false, marks);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  if (query.has("still")) { let n = 0; const count = () => { if (++n === 14) void fetch("/__go" + location.search); else requestAnimationFrame(count); }; requestAnimationFrame(count); }
  // ?lite draws at a fraction of the resolution, for checking controls without a GPU.
  if (query.has("lite")) { world.scale = 0.25; world.resize(); }
  Object.assign(window, { gitfall: {
    get diver() { return diver; }, get screen() { return screen; }, get course() { return course; }, get scene() { return scene; }, get after() { return after; }, get ready() { return ready; },
    /** Straight to the parachute opening, or held at a number of seconds after it. */
    land(at?: number) {
      start();
      diver.state = "safe"; diver.depth = opened = course.length + CHUTE; diver.speed = entry = 66; diver.x = 12; stage = 1;
      after = at ?? 0; canopy = Math.max(0.03, Math.min(1, after / 0.55)); holding = at !== undefined;
      diver.depth = opened + descend(after, entry, course.ground - 1.5 - opened).fallen; before = { ...diver };
      if (after >= TOUCH) finish();
    },
    pilot(on: boolean) { pilot = on ? findRoute(course, stopsFor(course.others)) : undefined; },
    /** Testing: the "Fall with me" id of the run just posted. */
    link: () => lastFall,
    /** Testing: the inputs of this fall and how it ended, to replay elsewhere. */
    tape: () => ({ tape: tape.tape, ...ended, tuned, scale: course.scale }),
    /** Skip to a week, steered by the pilot. */
    skip(week: number) { while (diver.state === "falling" && weekAt(diver.depth) < week) step(); stage = 1; before = { ...diver }; world.cut(); },
  } });
  if (frozen !== undefined) { $<HTMLInputElement>("name").value = "torvalds"; board(demoYear(demoName), "torvalds"); }
  // ?show=hit or ?show=safe opens on an end screen, ?show=fall mid-fall, ?show=steal or ?show=saved on a spare chute moment.
  const wanted = query.get("show");
  if (wanted) {
    course.others = placeOthers(course);
    start();
    pilot = findRoute(course, stopsFor(course.others));
    (window as any).gitfall.skip(wanted === "safe" ? 99 : Number(query.get("week") ?? (wanted === "storm" ? 0 : 22)));
    if (wanted === "storm") (window as any).gitfall.skip(course.storm - 0.7);
    pilot = undefined;
    if (wanted === "hit") while (diver.state === "falling") step();
    if (wanted === "safe") { diver.depth = course.ground - 1.5; opened = diver.depth; canopy = 1; }
    if (wanted === "landing") (window as any).gitfall.land(query.has("at") ? Number(query.get("at")) : undefined);
    if (wanted === "paused") { hud(); pause(); }
    if (wanted === "steal" || wanted === "saved") {
      if (wanted === "steal") pilot = findRoute(course, stopsFor(course.others));
      else diver.spares = 1;
      while (diver.state === "falling" && !(wanted === "steal" ? diver.stolen.length : diver.broken.length)) step();
      for (let i = 0; i < 13; i++) step();
      pilot = undefined; holding = true;
    } else if (!["fall", "storm", "paused", "landing"].includes(wanted)) { after = wanted === "safe" ? TOUCH + 3 : 2; tumble = wanted === "hit" ? 0.4 : 0; finish(); }
  }
  // ?bench=<url> lets the pilot fall for a while and reports real frame times.
  const bench = query.get("bench");
  if (bench) {
    if (!query.has("title")) board(demoYear(demoName), query.get("as") ?? "Git Fall");
    if (query.get("go")) skipping = true;
    // ?go=1.5:20,4:-1 skips to week 20 at 1.5s after the jump and lets go of the controls at 4s.
    const stops = (query.get("go") ?? "").split(",").filter(Boolean).map((s) => s.split(":").map(Number));
    // ?snap=0.2,0.8 collects frames at those moments into one contact sheet.
    const snaps = (query.get("snap") ?? "").split(",").filter(Boolean).map(Number);
    const sheet = document.createElement("canvas"); sheet.width = 1600; sheet.height = 450 * Math.ceil(snaps.length / 2);
    let taken = 0;
    const times: number[] = [];
    let out = query.has("title") ? performance.now() : 0;
    const seconds = Number(query.get("seconds") ?? 14);
    let previous = performance.now();
    const lap = (now: number) => {
      times.push(now - previous); previous = now;
      if (taken < snaps.length && (screen === "scene" ? scene : LEAP + diver.time) > snaps[taken]) {
        world.renderer.render(world.scene, world.camera);
        sheet.getContext("2d")!.drawImage(world.renderer.domElement, (taken % 2) * 800, Math.floor(taken / 2) * 450, 800, 450);
        taken++;
      }
      if (screen !== "fall" && !out) { requestAnimationFrame(lap); return; } // the clock starts at the jump
      out ||= now;
      if (stops.length && now - out > stops[0][0] * 1000) {
        const [, week] = stops.shift()!;
        pilot = week < 0 ? undefined : findRoute(course, stopsFor(course.others));
        if (week >= 0) { (window as any).gitfall.skip(week); times.length = 0; } // measure from here, not the plane
      }
      if (now - out < seconds * 1000 && !(snaps.length && taken === snaps.length)) return void requestAnimationFrame(lap);
      times.sort((a, b) => a - b);
      const at = (p: number) => times[Math.floor(times.length * p)].toFixed(1);
      const gl = world.renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info");
      const size = [innerWidth, innerHeight, world.renderer.getPixelRatio()], { triangles } = world.renderer.info.render;
      world.renderer.render(world.scene, world.camera);
      const shot = (taken ? sheet : world.renderer.domElement).toDataURL("image/jpeg", 0.9);
      void fetch(bench, { method: "POST", mode: "no-cors", body: JSON.stringify({ gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL), size, frames: times.length, median: at(0.5), p95: at(0.95), p99: at(0.99), triangles, state: diver.state, time: diver.time, shot }) });
    };
    requestAnimationFrame(lap);
  }
}
