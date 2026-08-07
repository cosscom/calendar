ALTER TABLE "calendars" ADD COLUMN "is_primary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
--> hand-added: backfill. Every calendar that already exists was provisioned as
--> the user's only one, so the oldest native calendar per owner IS their
--> primary. Without this, existing users would come back from their next page
--> load with a second, empty "Calendar" — the exact bug the index is here to
--> prevent. Runs before the index, and picks one row per owner, so it cannot
--> violate it.
UPDATE "calendars" SET "is_primary" = true WHERE "id" IN (
  SELECT DISTINCT ON ("owner_id") "id" FROM "calendars"
  WHERE "kind" = 'native'
  ORDER BY "owner_id", "created_at", "id"
);--> statement-breakpoint
CREATE UNIQUE INDEX "calendars_owner_primary_idx" ON "calendars" USING btree ("owner_id") WHERE "calendars"."is_primary";