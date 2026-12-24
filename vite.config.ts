import { type Plugin, defineConfig, loadEnv } from "vite";
import { calendar } from "./server/calendar";
import { callback, me, out, start } from "./server/auth";
import { record, shared } from "./server/record";
import { sessionCookie, signing } from "./server/sign";
import { run } from "./server/dev-redis";

// The handlers read process.env, as they do on Vercel. Locally that comes from .env files (gitignored).
Object.assign(process.env, loadEnv("development", process.cwd(), ""));
const handlers: Record<string, (r: Request) => Promise<Response>> = {
  "/api/calendar": calendar, "/api/auth/start": start, "/api/auth/callback": callback, "/api/auth/me": me, "/api/auth/out": out, "/api/record": record, "/api/fall": shared,
};

/** Serves the same handler locally that api/calendar.ts serves when deployed. */
const api: Plugin = {
  name: "calendar",
  configureServer(server) {
    // Development only: see ?still in main.ts.
    const waiting = new Map<string, () => void>();
    server.middlewares.use("/__wait", (req, res) => { const end = () => res.end(); waiting.set(req.url ?? "", end); setTimeout(end, 45_000); });
    server.middlewares.use("/__go", (req, res) => { waiting.get(req.url ?? "")?.(); waiting.delete(req.url ?? ""); res.end(); });
    // Development only: a Redis in memory, used when .env.development.local points KV_REST_API_URL here.
    server.middlewares.use("/__redis/pipeline", (req, res) => {
      let t = ""; req.on("data", (c) => (t += c));
      req.on("end", () => res.end(JSON.stringify((JSON.parse(t) as string[][]).map((c) => ({ result: run(c) })))));
    });
    // Development only: sign in as anyone, so boards can be tried without a GitHub app.
    server.middlewares.use("/__sign-in", async (req, res) => {
      const login = new URL(req.originalUrl ?? "/", "http://localhost").searchParams.get("as");
      if (!login || !signing()) return void res.writeHead(400).end("Needs ?as= and AUTH_SECRET");
      res.writeHead(302, { "set-cookie": (await sessionCookie(login)).replace("; Secure", ""), location: "/" }).end();
    });
    for (const [path, handle] of Object.entries(handlers)) server.middlewares.use(path, async (req, res, next) => {
      if ((req.originalUrl ?? "").split("?")[0] !== path) return next();
      const body = req.method === "POST" ? await new Promise<string>((done) => { let t = ""; req.on("data", (c) => (t += c)); req.on("end", () => done(t)); }) : undefined;
      const headers = new Headers(Object.entries(req.headers).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])) as [string, string][]);
      const answer = await handle(new Request(new URL(req.originalUrl ?? "/", `http://${req.headers.host}`), { method: req.method, headers, body }));
      res.statusCode = answer.status;
      answer.headers.forEach((v, k) => { if (k !== "set-cookie") res.setHeader(k, v); });
      const cookies = answer.headers.getSetCookie().map((c) => c.replace("; Secure", "")); // localhost is http
      if (cookies.length) res.setHeader("set-cookie", cookies);
      res.end(await answer.text());
    });
  },
};
export default defineConfig({ plugins: [api], worker: { format: "es" } });
