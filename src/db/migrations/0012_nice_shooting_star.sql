ALTER TABLE "user_preferences" ADD COLUMN "display_time_zone" text;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "secondary_time_zones" jsonb;