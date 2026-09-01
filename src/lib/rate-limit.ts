import { getCache } from "@vercel/functions";

export type Rule = { key: string; limit: number; windowSec: number };

const cache = () => getCache({ namespace: "rl" });

/**
 * Fixed-window counters in the Runtime Cache (per region; in-memory when
 * running locally). Every rule must pass; the first that fails names the wait.
 */
export async function rateLimit(rules: Rule[]): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
  const c = cache();
  const window = (r: Rule) => Math.floor(Date.now() / 1000 / r.windowSec);
  const keyOf = (r: Rule) => `${r.key}:${window(r)}`;

  for (const r of rules) {
    const n = Number((await c.get(keyOf(r))) ?? 0);
    if (n >= r.limit) {
      const retryAfter = (window(r) + 1) * r.windowSec - Math.floor(Date.now() / 1000);
      return { ok: false, retryAfter: Math.max(1, retryAfter) };
    }
  }
  await Promise.all(
    rules.map(async (r) => {
      const n = Number((await c.get(keyOf(r))) ?? 0);
      await c.set(keyOf(r), n + 1, { ttl: r.windowSec });
    }),
  );
  return { ok: true };
}

export function clientIp(request: Request) {
  const h = request.headers;
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}
