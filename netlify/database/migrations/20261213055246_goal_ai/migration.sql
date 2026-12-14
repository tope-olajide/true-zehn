CREATE TABLE "goal_journal_stories" (
	"goal_id" uuid PRIMARY KEY,
	"workspace_id" uuid NOT NULL,
	"headline" text NOT NULL,
	"paragraphs" jsonb NOT NULL,
	"model" text NOT NULL,
	"input_hash" text NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "record_links" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "goal_journal_stories" ADD CONSTRAINT "goal_journal_stories_goal_id_goals_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goal_journal_stories" ADD CONSTRAINT "goal_journal_stories_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;