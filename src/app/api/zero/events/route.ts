/**
 * Harness-only REST view of the upstream table, for the e2e spec and the
 * sync benchmark: read what Postgres actually holds, seed N rows straight
 * into it (zero-cache replicates them out), wipe it. Not part of the sync
 * path and disabled in production.
 */
import { pool } from "@/zero/db-provider";
import { eventToRow, rowToEvent } from "@/zero/convert";
import type { EventRow } from "@/zero/schema";
import type { CalEvent } from "kloq";

const COLUMNS = `id, title, description, color, location, meeting_url AS "meetingUrl",
  attendees, organizer, reminders, busy, read_only AS "readOnly", calendar_id AS "calendarId",
  rrule, exdates, recurrence_id AS "recurrenceId", time_zone AS "timeZone", all_day AS "allDay",
  start_at AS "start", end_at AS "end", start_ms AS "startMs", end_ms AS "endMs"`;

const guard = () =>
  process.env.NODE_ENV === "production"
    ? Response.json({ error: "disabled in production" }, { status: 404 })
    : null;

export async function GET(request: Request) {
  const blocked = guard();
  if (blocked) return blocked;
  const id = new URL(request.url).searchParams.get("id");
  const { rows } = id
    ? await pool.query<EventRow>(`SELECT ${COLUMNS} FROM "event" WHERE id = $1`, [id])
    : await pool.query<EventRow>(`SELECT ${COLUMNS} FROM "event" ORDER BY start_ms`);
  return Response.json({ count: rows.length, events: rows.map(rowToEvent) });
}

export async function DELETE() {
  const blocked = guard();
  if (blocked) return blocked;
  const { rowCount } = await pool.query(`DELETE FROM "event"`);
  return Response.json({ deleted: rowCount ?? 0 });
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const offsetString = (d: Date) => {
  const o = -d.getTimezoneOffset();
  const sign = o >= 0 ? "+" : "-";
  return `${sign}${pad2(Math.floor(Math.abs(o) / 60))}:${pad2(Math.abs(o) % 60)}`;
};
/** RFC 3339 with the server's local offset — the same shape kloq's `formatInstant` writes. */
const instant = (d: Date) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:00${offsetString(d)}`;

/** Deterministic spread of `count` events over ±`spreadDays`, same recipe as `demo/stress.ts`. */
function stressEvents(count: number, spreadDays = 365): CalEvent[] {
  let a = 1;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const colors = ["blue", "violet", "emerald", "amber", "rose"] as const;
  const out: CalEvent[] = [];
  const half = Math.floor(spreadDays / 2);
  for (let i = 0; i < count; i++) {
    const day = new Date();
    day.setDate(day.getDate() + Math.floor(rand() * spreadDays) - half);
    day.setHours(0, 0, 0, 0);
    const color = colors[Math.floor(rand() * colors.length)];
    const start = new Date(day);
    start.setMinutes(7 * 60 + Math.floor(rand() * 52) * 15);
    const end = new Date(start);
    end.setMinutes(end.getMinutes() + 15 + Math.floor(rand() * 8) * 15);
    out.push({ id: `s${i}`, title: `Event ${i}`, start: instant(start), end: instant(end), color });
  }
  return out;
}

/** `POST {count}` seeds synthetic rows; `POST {events}` inserts the given ones. Replaces the table. */
export async function POST(request: Request) {
  const blocked = guard();
  if (blocked) return blocked;
  const body = (await request.json().catch(() => ({}))) as { count?: number; events?: CalEvent[] };
  const events = body.events ?? stressEvents(Math.min(Math.max(body.count ?? 0, 0), 100_000));
  const rows = events.map(eventToRow);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM "event"`);
    // multi-row insert in chunks; 21 columns × 400 rows stays well under the 65k-param limit
    const keys = Object.keys(rows[0] ?? eventToRow({ id: "", title: "", start: "", end: "" }));
    const cols = `id, title, description, color, location, meeting_url, attendees, organizer, reminders, busy, read_only,
      calendar_id, rrule, exdates, recurrence_id, time_zone, all_day, start_at, end_at, start_ms, end_ms`;
    const order = ["id","title","description","color","location","meetingUrl","attendees","organizer","reminders","busy","readOnly",
      "calendarId","rrule","exdates","recurrenceId","timeZone","allDay","start","end","startMs","endMs"] as const;
    void keys;
    for (let i = 0; i < rows.length; i += 400) {
      const chunk = rows.slice(i, i + 400);
      const params: unknown[] = [];
      const tuples = chunk.map((r) => {
        const ph = order.map((k) => {
          const v = r[k];
          params.push(v !== null && typeof v === "object" ? JSON.stringify(v) : v);
          return `$${params.length}`;
        });
        return `(${ph.join(",")})`;
      });
      await client.query(`INSERT INTO "event" (${cols}) VALUES ${tuples.join(",")}`, params);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return Response.json({ seeded: rows.length });
}
