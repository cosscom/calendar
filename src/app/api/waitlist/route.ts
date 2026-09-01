/**
 * POST /api/waitlist — proxies the form to Cal.com so the API key never
 * leaves the server, behind per-IP, per-email and global rate limits.
 */

import { calConfigured, submitRoutingForm } from "@/lib/cal-waitlist";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX = { name: 120, email: 254, company: 120, notes: 1000 } as const;

type Body = Partial<Record<keyof typeof MAX | "website", unknown>>;

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return Response.json({ error: "Send JSON." }, { status: 400 });
  }
  // honeypot: real browsers leave it empty
  if (body.website) return Response.json({ ok: true }, { status: 202 });

  const field = (k: keyof typeof MAX) => String(body[k] ?? "").trim().slice(0, MAX[k]);
  const email = field("email").toLowerCase();
  if (!EMAIL.test(email)) return Response.json({ error: "That email doesn't look right." }, { status: 400 });

  const limited = await rateLimit([
    { key: `ip:${clientIp(request)}`, limit: 5, windowSec: 600 },
    { key: `email:${email}`, limit: 2, windowSec: 3600 },
    { key: "all", limit: 300, windowSec: 3600 },
  ]);
  if (!limited.ok) {
    return Response.json(
      { error: "Too many requests — try again in a few minutes." },
      { status: 429, headers: { "Retry-After": String(limited.retryAfter) } },
    );
  }

  if (!calConfigured()) {
    console.error("waitlist: CAL_API_KEY / CAL_ROUTING_FORM_ID / CAL_ORG_ID not set");
    return Response.json({ error: "The waitlist isn't open yet. Email hello@kloq.dev instead." }, { status: 503 });
  }

  try {
    const result = await submitRoutingForm({
      email,
      name: field("name"),
      company: field("company"),
      notes: field("notes"),
    });
    return Response.json({ ok: true, ...result }, { status: 202 });
  } catch (e) {
    console.error("waitlist", e);
    return Response.json({ error: "Couldn't reach the waitlist. Try again in a minute." }, { status: 502 });
  }
}
