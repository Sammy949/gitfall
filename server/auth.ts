import { clearCookie, sessionCookie, signedIn, signing } from "./sign.js";
import { storing } from "./store.js";

/**
 * Sign in with GitHub, only to learn who you are. No scopes are asked for, the token is revoked as soon as the
 * username is known, and all Git Fall keeps is a signed cookie with that username.
 */
const id = () => process.env.GITHUB_CLIENT_ID;
const secret = () => process.env.GITHUB_CLIENT_SECRET;
export const enabled = () => !!(id() && secret() && signing() && storing());

const STATE = "gitfall_state";
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const callbackUrl = (request: Request) => new URL("/api/auth/callback", request.url).href;

/** Off to GitHub. ?popup marks a sign-in window that should close itself afterwards. */
export async function start(request: Request): Promise<Response> {
  if (!enabled()) return json(503, { error: "Sign-in isn't set up here." });
  const state = `${crypto.randomUUID()}${new URL(request.url).searchParams.has("popup") ? ".popup" : ""}`;
  const to = new URL("https://github.com/login/oauth/authorize");
  to.search = new URLSearchParams({ client_id: id()!, redirect_uri: callbackUrl(request), state, allow_signup: "false" }).toString();
  return new Response(null, { status: 302, headers: { location: to.href, "set-cookie": `${STATE}=${state}; Path=/api/auth; Max-Age=600; HttpOnly; Secure; SameSite=Lax`, "cache-control": "no-store" } });
}

const page = (popup: boolean, login: string | undefined, error?: string) => {
  const say = error ?? `Signed in as @${login}.`;
  // A sign-in window tells the game through storage, then closes. A full-page sign-in goes back to the game.
  const script = popup
    ? `try{localStorage.setItem("gitfall-sign-in",JSON.stringify({login:${JSON.stringify(login ?? null)},error:${JSON.stringify(error ?? null)},at:Date.now()}))}catch{}window.close();`
    : `location.replace("/");`;
  return new Response(
    `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Git Fall</title>` +
      `<body style="font:500 18px system-ui;display:grid;place-items:center;height:90vh;color:#0b2f3a;background:#fdfdfa"><p>${say.replace(/[<>&]/g, "")} <a href="/">Back to Git Fall</a></p><script>${script}</script>`,
    { status: error ? 400 : 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": `${STATE}=; Path=/api/auth; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } },
  );
};

export async function callback(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const expected = request.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${STATE}=`))?.slice(STATE.length + 1);
  const popup = !!expected?.endsWith(".popup");
  if (!enabled()) return page(popup, undefined, "Sign-in isn't set up here.");
  if (!expected || query.get("state") !== expected) return page(popup, undefined, "That sign-in didn't start here. Try again.");
  if (!query.get("code")) return page(popup, undefined, "GitHub didn't sign you in.");
  try {
    const exchange = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ client_id: id(), client_secret: secret(), code: query.get("code"), redirect_uri: callbackUrl(request) }),
      signal: AbortSignal.timeout(10_000),
    });
    const { access_token: token } = (await exchange.json()) as { access_token?: string };
    if (!token) return page(popup, undefined, "GitHub didn't sign you in. Try again.");
    const user = await fetch("https://api.github.com/user", { headers: { authorization: `Bearer ${token}`, "user-agent": "gitfall", accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(10_000) });
    const { login } = (await user.json()) as { login?: string };
    // Done with the token: give it back.
    await fetch(`https://api.github.com/applications/${id()}/token`, {
      method: "DELETE",
      headers: { authorization: `Basic ${Buffer.from(`${id()}:${secret()}`).toString("base64")}`, "user-agent": "gitfall", accept: "application/vnd.github+json", "content-type": "application/json" },
      body: JSON.stringify({ access_token: token }),
      signal: AbortSignal.timeout(10_000),
    }).catch((error) => console.error("revoke", error));
    if (!login) return page(popup, undefined, "GitHub didn't say who you are. Try again.");
    const answer = page(popup, login);
    answer.headers.append("set-cookie", await sessionCookie(login));
    return answer;
  } catch (error) {
    console.error("sign-in", error);
    return page(popup, undefined, "Couldn't reach GitHub. Try again.");
  }
}

/** Who is signed in, and whether signing in is possible here at all. */
export async function me(request: Request): Promise<Response> {
  return json(200, { login: (await signedIn(request)) ?? null, enabled: enabled() });
}
export async function out(request: Request): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "Use POST." });
  return json(200, { login: null }, { "set-cookie": clearCookie });
}
