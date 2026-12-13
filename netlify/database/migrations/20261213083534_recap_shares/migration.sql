ALTER TABLE "recaps" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "recaps" ADD COLUMN "shared_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "recaps" ADD CONSTRAINT "recaps_share_token_key" UNIQUE("share_token");