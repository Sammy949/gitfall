/** Signed values: calendar receipts and the sign-in cookie. AUTH_SECRET lives only in the deploy's environment. */
const encoder = new TextEncoder();
let key: Promise<CryptoKey> | undefined;
export const signing = () => !!process.env.AUTH_SECRET;

function secret() {
  if (!process.env.AUTH_SECRET) throw new Error("AUTH_SECRET is not set");
  return (key ??= crypto.subtle.importKey("raw", encoder.encode(process.env.AUTH_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]));
}
const b64 = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString("base64url");

export async function sign(text: string): Promise<string> {
  return b64(await crypto.subtle.sign("HMAC", await secret(), encoder.encode(text)));
}
export async function verify(text: string, signature: string): Promise<boolean> {
  try { return await crypto.subtle.verify("HMAC", await secret(), Buffer.from(signature, "base64url"), encoder.encode(text)); } catch { return false; }
}

/** What a calendar receipt vouches for. */
export const calendarText = (c: { login: string; end: string; counts: number[] }) => `calendar|${c.login.toLowerCase()}|${c.end}|${c.counts.join(",")}`;

// The sign-in cookie: who you are on GitHub, for 30 days. The GitHub token itself is never kept.
const COOKIE = "gitfall";
const DAYS = 30;
export async function sessionCookie(login: string): Promise<string> {
  const value = `${login}.${Date.now() + DAYS * 86_400_000}`;
  return `${COOKIE}=${value}.${await sign(`session|${value}`)}; Path=/; Max-Age=${DAYS * 86_400}; HttpOnly; Secure; SameSite=Lax`;
}
export const clearCookie = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
export async function signedIn(request: Request): Promise<string | undefined> {
  const raw = request.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const [login, until, signature] = raw?.split(".") ?? [];
  if (!login || !signature || !(Number(until) > Date.now()) || !signing()) return;
  return (await verify(`session|${login}.${until}`, signature)) ? login : undefined;
}
