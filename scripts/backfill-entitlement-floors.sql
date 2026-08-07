-- Grandfather backfill (PLAN.pro.md, milestone P1 deploy checklist).
-- Run ONCE against production, BEFORE Stripe env is set (i.e. before the
-- connection meter can fire): every user keeps what they already have.
--
--   psql "$DATABASE_URL" -f scripts/backfill-entitlement-floors.sql
--
-- Floors only ever rise; re-running is harmless (GREATEST upsert). Users at
-- 0 or 1 authed connections get no row — the free default already covers them.

INSERT INTO entitlement_floors (user_id, max_connections)
SELECT user_id, COUNT(*)::int
FROM calendar_connections
WHERE account_id IS NOT NULL
  AND status != 'revoked'
GROUP BY user_id
HAVING COUNT(*) > 1
ON CONFLICT (user_id) DO UPDATE
SET max_connections = GREATEST(
  entitlement_floors.max_connections,
  EXCLUDED.max_connections
);
