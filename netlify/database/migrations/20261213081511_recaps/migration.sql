CREATE TABLE "recaps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"created_by_member_id" uuid NOT NULL,
	"kind" text DEFAULT 'recap' NOT NULL,
	"subject" jsonb NOT NULL,
	"period" jsonb NOT NULL,
	"title" text NOT NULL,
	"audience" text DEFAULT 'private' NOT NULL,
	"audience_team_id" uuid,
	"status" text NOT NULL,
	"metrics" jsonb NOT NULL,
	"moments" jsonb NOT NULL,
	"chapters" jsonb DEFAULT '[]' NOT NULL,
	"reflection" text,
	"model" text,
	"input_hash" text NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "recaps_ws_idx" ON "recaps" ("workspace_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "recaps_creator_idx" ON "recaps" ("created_by_member_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "recaps" ADD CONSTRAINT "recaps_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "recaps" ADD CONSTRAINT "recaps_created_by_member_id_workspace_members_id_fkey" FOREIGN KEY ("created_by_member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;