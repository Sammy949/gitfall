/** Redis over Upstash's REST API. The URL and token come from the Vercel Marketplace integration's environment. */
const url = () => process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = () => process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
export const storing = () => !!(url() && token());

/** Several commands in one round trip. Each answer is the command's result. */
export async function redis(...commands: (string | number)[][]): Promise<unknown[]> {
  if (!storing()) throw new Error("Redis is not configured");
  const answer = await fetch(`${url()}/pipeline`, {
    method: "POST",
    headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" },
    body: JSON.stringify(commands.map((c) => c.map(String))),
    signal: AbortSignal.timeout(10_000),
  });
  if (!answer.ok) throw new Error(`Redis ${answer.status}`);
  const results = (await answer.json()) as { result?: unknown; error?: string }[];
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(`Redis: ${failed.error}`);
  return results.map((r) => r.result);
}
