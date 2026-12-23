import { type Plugin, defineConfig } from "vite";
import { calendar } from "./server/calendar";

/** Serves the same handler locally that api/calendar.ts serves when deployed. */
const api: Plugin = {
  name: "calendar",
  configureServer(server) {
    // Development only: see ?still in main.ts.
    const waiting = new Map<string, () => void>();
    server.middlewares.use("/__wait", (req, res) => { const end = () => res.end(); waiting.set(req.url ?? "", end); setTimeout(end, 45_000); });
    server.middlewares.use("/__go", (req, res) => { waiting.get(req.url ?? "")?.(); waiting.delete(req.url ?? ""); res.end(); });
    server.middlewares.use("/api/calendar", async (req, res) => {
      const answer = await calendar(new Request(new URL(req.originalUrl ?? "/", "http://localhost")));
      res.statusCode = answer.status;
      answer.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(await answer.text());
    });
  },
};
export default defineConfig({ plugins: [api], worker: { format: "es" } });
