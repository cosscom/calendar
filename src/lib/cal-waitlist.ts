/**
 * The waitlist is a Cal.com routing form, submitted headlessly. The keys of
 * `answers` must be the form's field identifiers.
 *
 *   CAL_API_KEY          cal_live_…
 *   CAL_ROUTING_FORM_ID  the form's id (from its URL in app.cal.com/routing)
 *   CAL_ORG_ID           the organisation that owns the form — or, for a
 *   CAL_TEAM_ID          team outside an organisation, the team instead
 */

const API = process.env.CAL_API_URL ?? "https://api.cal.com/v2";

export const calConfigured = () =>
  Boolean(process.env.CAL_API_KEY && process.env.CAL_ROUTING_FORM_ID && (process.env.CAL_ORG_ID || process.env.CAL_TEAM_ID));

export type RoutingResult = { message?: string; redirectUrl?: string };

export async function submitRoutingForm(answers: Record<string, string>): Promise<RoutingResult> {
  const form = process.env.CAL_ROUTING_FORM_ID!;
  const owner = process.env.CAL_ORG_ID ? `organizations/${process.env.CAL_ORG_ID}` : `teams/${process.env.CAL_TEAM_ID}`;
  const start = new Date();
  const end = new Date(start.getTime() + 7 * 86_400_000);
  const url = new URL(`${API}/${owner}/routing-forms/${form}/responses`);
  url.searchParams.set("start", start.toISOString());
  url.searchParams.set("end", end.toISOString());

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.CAL_API_KEY}`,
      "cal-api-version": "2024-08-13",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(answers),
    signal: AbortSignal.timeout(10_000),
  });

  const body = (await res.json().catch(() => null)) as {
    status?: string;
    error?: { message?: string };
    data?: { routingCustomMessage?: string; routingExternalRedirectUrl?: string };
  } | null;

  if (!res.ok || body?.status === "error") {
    throw new Error(`cal.com ${res.status}: ${body?.error?.message ?? "routing form submission failed"}`);
  }
  return { message: body?.data?.routingCustomMessage, redirectUrl: body?.data?.routingExternalRedirectUrl };
}
