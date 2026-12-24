/** Development and tests only: just enough of Upstash's REST pipeline, in memory, for the commands the board uses. */
const data = new Map<string, any>();
export function run([name, key, ...args]: string[]): unknown {
  const zset = () => (data.get(key) ?? data.set(key, new Map<string, number>()).get(key)) as Map<string, number>;
  const ranked = () => [...zset()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1)).map(([m]) => m);
  switch (name) {
    case "GET": return data.get(key) ?? null;
    case "SET": data.set(key, args[0]); return "OK";
    case "EXPIRE": return 1;
    case "ZSCORE": return zset().has(args[0]) ? String(zset().get(args[0])) : null;
    case "ZADD": zset().set(args[1], Number(args[0])); return 1;
    case "ZREVRANK": return ranked().indexOf(args[0]);
    case "ZCARD": return zset().size;
    case "ZREVRANGE": return ranked().slice(Number(args[0]), Number(args[1]) + 1);
    case "HSET": { const h = data.get(key) ?? data.set(key, new Map()).get(key); h.set(args[0], args[1]); return 1; }
    case "HMGET": return args.map((f) => data.get(key)?.get(f) ?? null);
  }
  throw new Error(`no ${name}`);
}
