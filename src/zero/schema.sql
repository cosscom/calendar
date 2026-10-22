-- The Zero demo's upstream table: one row per CalEvent.
-- Apply with `npm run zero:db` (psql against ZERO_UPSTREAM_DB).
-- Instants stay as the ISO strings kloq already uses; start_ms/end_ms exist
-- for range filters and ordering, derived on write by the mutators.
CREATE TABLE IF NOT EXISTS "event" (
  id            text PRIMARY KEY,
  title         text NOT NULL,
  description   text,
  color         text,
  location      text,
  meeting_url   text,
  attendees     jsonb,
  organizer     text,
  reminders     jsonb,
  busy          boolean,
  read_only     boolean,
  calendar_id   text,
  rrule         text,
  exdates       jsonb,
  recurrence_id text,
  time_zone     text,
  all_day       boolean NOT NULL DEFAULT false,
  start_at      text NOT NULL,
  end_at        text NOT NULL,
  start_ms      double precision NOT NULL,
  end_ms        double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS event_start_ms ON "event" (start_ms);
CREATE INDEX IF NOT EXISTS event_end_ms ON "event" (end_ms);
