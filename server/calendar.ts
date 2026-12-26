import { calendarText, sign, signing } from "./sign.js";

/** A username in, a year of daily counts out. Reads GitHub's public calendar, so no token is needed. */
export type Calendar = { login: string; counts: number[]; end: string; receipt?: string };
const NAME = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

export function parseCalendar(html: string, today = new Date().toISOString().slice(0, 10)): { counts: number[]; end: string } {
  const dates = new Map<string, string>();
  for (const [tag] of html.matchAll(/<td[^>]*data-date[^>]*>/g)) {
    const date = /data-date="([\d-]+)"/.exec(tag)?.[1], id = /\bid="([^"]+)"/.exec(tag)?.[1];
    if (date && id) dates.set(id, date);
  }
  const days = new Map<string, number>();
  for (const [, id, text] of html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>([^<]*)/g)) {
    const date = dates.get(id);
    if (date) days.set(date, /^No /.test(text.trim()) ? 0 : Number(/^([\d,]+)/.exec(text.trim())?.[1].replaceAll(",", "") ?? NaN));
  }
  // The UTC day can run ahead of the visitor's own, never more than one day.
  const limit = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  const sorted = [...days].filter(([date]) => date <= limit).sort(([a], [b]) => (a < b ? -1 : 1));
  const span = sorted.length && (Date.parse(sorted.at(-1)![0]) - Date.parse(sorted[0][0])) / 86_400_000 + 1;
  if (sorted.length < 300 || span !== sorted.length || sorted.some(([, n]) => !Number.isFinite(n))) throw new Error("Unexpected calendar");
  return { counts: sorted.map(([, n]) => n), end: sorted.at(-1)![0] };
}

/** GitHub's contributions wrapper with no days in it: the account has no graph. Anything else unexpected stays an error. */
export const noGraph = (html: string) => html.includes("js-yearly-contributions") && !html.includes("data-date");

const reply = (status: number, body: unknown, cache = "no-store") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": cache } });

export async function calendar(request: Request): Promise<Response> {
  const login = new URL(request.url).searchParams.get("user")?.trim().replace(/^@/, "") ?? "";
  if (!NAME.test(login)) return reply(400, { error: "That isn't a GitHub username." });
  try {
    const page = await fetch(`https://github.com/users/${login}/contributions`, {
      headers: { "x-requested-with": "XMLHttpRequest", "accept-language": "en", "user-agent": "gitfall" },
      signal: AbortSignal.timeout(25_000),
    });
    if (page.status === 404) return reply(404, { error: `No GitHub user is called ${login}.` }); // organizations land here too
    if (page.status === 429) return reply(429, { error: "GitHub is busy. Try again in a minute." });
    if (!page.ok) throw new Error(`GitHub ${page.status}`);
    const html = await page.text();
    // Some accounts (like @ghost, which stands in for deleted users) get the wrapper with no graph inside.
    if (noGraph(html)) return reply(404, { error: `@${login} doesn't have a contribution graph on GitHub.` });
    const year = { login, ...parseCalendar(html) };
    // The receipt lets a run on this year be posted later without asking GitHub again.
    const receipt = signing() ? await sign(calendarText(year)) : undefined;
    return reply(200, { ...year, receipt } satisfies Calendar, "public, s-maxage=3600");
  } catch (error) {
    console.error("calendar", error);
    return reply(502, { error: "Couldn't reach GitHub. Try again." });
  }
}
