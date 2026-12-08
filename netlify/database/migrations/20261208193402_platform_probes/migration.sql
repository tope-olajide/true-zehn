CREATE TABLE "platform_probes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"kind" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"value" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "platform_probes_kind_idx" ON "platform_probes" ("kind","created_at" DESC NULLS LAST);