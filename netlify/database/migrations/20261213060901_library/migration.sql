CREATE TABLE "learning_goals" (
	"member_id" uuid PRIMARY KEY,
	"workspace_id" uuid NOT NULL,
	"period" text DEFAULT 'week' NOT NULL,
	"target" integer DEFAULT 1 NOT NULL,
	"streaks" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_highlights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"item_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"quote" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"type" text DEFAULT 'article' NOT NULL,
	"title" text NOT NULL,
	"url" text,
	"author" text,
	"site_name" text,
	"topics" jsonb DEFAULT '[]' NOT NULL,
	"visibility" text DEFAULT 'private' NOT NULL,
	"team_id" uuid,
	"project_id" uuid,
	"status" text DEFAULT 'inbox' NOT NULL,
	"notes" text,
	"content" text,
	"excerpt" text,
	"word_count" integer,
	"pdf_key" text,
	"summary" text,
	"key_ideas" jsonb,
	"summary_source" text,
	"summary_model" text,
	"summary_at" timestamp with time zone,
	"summary_hash" text,
	"fetch_error" text,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_reflections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"item_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"body" text NOT NULL,
	"shared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "learning_highlights_item_idx" ON "learning_highlights" ("item_id");--> statement-breakpoint
CREATE INDEX "learning_highlights_member_idx" ON "learning_highlights" ("member_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "learning_items_owner_idx" ON "learning_items" ("owner_member_id","status");--> statement-breakpoint
CREATE INDEX "learning_items_ws_idx" ON "learning_items" ("workspace_id","visibility","saved_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "learning_items_completed_idx" ON "learning_items" ("owner_member_id","completed_at");--> statement-breakpoint
CREATE INDEX "learning_reflections_item_idx" ON "learning_reflections" ("item_id");--> statement-breakpoint
ALTER TABLE "learning_goals" ADD CONSTRAINT "learning_goals_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "learning_goals" ADD CONSTRAINT "learning_goals_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "learning_highlights" ADD CONSTRAINT "learning_highlights_item_id_learning_items_id_fkey" FOREIGN KEY ("item_id") REFERENCES "learning_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "learning_highlights" ADD CONSTRAINT "learning_highlights_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_owner_member_id_workspace_members_id_fkey" FOREIGN KEY ("owner_member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_team_id_teams_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "learning_reflections" ADD CONSTRAINT "learning_reflections_item_id_learning_items_id_fkey" FOREIGN KEY ("item_id") REFERENCES "learning_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "learning_reflections" ADD CONSTRAINT "learning_reflections_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;