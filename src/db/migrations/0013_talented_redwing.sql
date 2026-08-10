ALTER TABLE "user_preferences" ADD COLUMN "week_starts_on" integer;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "show_weekends" boolean;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "show_declined_events" boolean;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "keymap" jsonb;