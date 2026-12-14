CREATE TABLE "ai_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid,
	"user_id" text,
	"feature" text NOT NULL,
	"model" text,
	"status" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"est_credits" numeric(10,4) DEFAULT '0' NOT NULL,
	"detail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "briefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	"brief_date" date NOT NULL,
	"headline" text NOT NULL,
	"key_points" jsonb NOT NULL,
	"snapshot" jsonb NOT NULL,
	"input_hash" text NOT NULL,
	"source" text NOT NULL,
	"model" text,
	"fallback_reason" text,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"viewed_at" timestamp with time zone,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "ai_usage_created_idx" ON "ai_usage" ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ai_usage_user_created_idx" ON "ai_usage" ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "briefs_member_scope_date_uq" ON "briefs" ("member_id","scope_key","brief_date");--> statement-breakpoint
CREATE INDEX "briefs_member_date_idx" ON "briefs" ("member_id","brief_date" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "briefs" ADD CONSTRAINT "briefs_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "briefs" ADD CONSTRAINT "briefs_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;