CREATE TABLE "app_credentials" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"app_id" text NOT NULL,
	"ciphertext" text NOT NULL,
	"key_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_installs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"app_id" text NOT NULL,
	"account_id" text,
	"credential_id" text,
	"label" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_error" text,
	"settings" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calendar_connections" DROP CONSTRAINT "calendar_connections_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "calendar_connections" DROP CONSTRAINT "calendar_connections_account_id_account_id_fk";
--> statement-breakpoint
ALTER TABLE "connection_calendars" DROP CONSTRAINT "connection_calendars_connection_id_calendar_connections_id_fk";
--> statement-breakpoint
DROP INDEX "calendar_connections_user_idx";--> statement-breakpoint
DROP INDEX "calendar_connections_account_idx";--> statement-breakpoint
ALTER TABLE "app_credentials" ADD CONSTRAINT "app_credentials_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_installs" ADD CONSTRAINT "app_installs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_installs" ADD CONSTRAINT "app_installs_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_installs" ADD CONSTRAINT "app_installs_credential_id_app_credentials_id_fk" FOREIGN KEY ("credential_id") REFERENCES "public"."app_credentials"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_installs_user_idx" ON "app_installs" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "app_installs_account_idx" ON "app_installs" USING btree ("account_id");--> statement-breakpoint
INSERT INTO "app_installs" ("id", "user_id", "app_id", "account_id", "credential_id", "label", "status", "last_error", "settings", "created_at", "updated_at")
SELECT "id", "user_id", "provider", "account_id", NULL, "account_label", "status", "last_error", NULL, "created_at", "updated_at"
FROM "calendar_connections"
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
ALTER TABLE "connection_calendars" ADD CONSTRAINT "connection_calendars_connection_id_app_installs_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."app_installs"("id") ON DELETE cascade ON UPDATE no action;