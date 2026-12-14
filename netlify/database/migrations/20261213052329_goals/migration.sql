CREATE TABLE "goal_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"goal_id" uuid NOT NULL,
	"title" text NOT NULL,
	"due_on" date,
	"done_at" timestamp with time zone,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "goal_people" (
	"goal_id" uuid,
	"member_id" uuid,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_people_pkey" PRIMARY KEY("goal_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "goal_stakeholder_teams" (
	"goal_id" uuid,
	"team_id" uuid,
	CONSTRAINT "goal_stakeholder_teams_pkey" PRIMARY KEY("goal_id","team_id")
);
--> statement-breakpoint
CREATE TABLE "goal_updates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"goal_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"author_member_id" uuid,
	"body" text NOT NULL,
	"status" text NOT NULL,
	"progress" real NOT NULL,
	"current_value" real,
	"confidence" integer,
	"ai_drafted" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"parent_id" uuid,
	"depth" integer DEFAULT 0 NOT NULL,
	"type" text DEFAULT 'goal' NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"owner_member_id" uuid NOT NULL,
	"team_id" uuid,
	"visibility" text DEFAULT 'team' NOT NULL,
	"status" text DEFAULT 'not_started' NOT NULL,
	"progress_mode" text DEFAULT 'manual' NOT NULL,
	"start_value" real,
	"target_value" real,
	"current_value" real,
	"unit" text,
	"progress" real DEFAULT 0 NOT NULL,
	"confidence" integer,
	"start_date" date,
	"due_date" date,
	"cadence" text DEFAULT 'weekly' NOT NULL,
	"next_update_due" date,
	"last_update_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_by_member_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "goal_milestones_goal_idx" ON "goal_milestones" ("goal_id","position");--> statement-breakpoint
CREATE INDEX "goal_people_member_idx" ON "goal_people" ("member_id");--> statement-breakpoint
CREATE INDEX "goal_stakeholder_team_idx" ON "goal_stakeholder_teams" ("team_id");--> statement-breakpoint
CREATE INDEX "goal_updates_goal_idx" ON "goal_updates" ("goal_id","published_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "goals_id_ws_uq" ON "goals" ("id","workspace_id");--> statement-breakpoint
CREATE INDEX "goals_ws_idx" ON "goals" ("workspace_id","archived_at");--> statement-breakpoint
CREATE INDEX "goals_parent_idx" ON "goals" ("parent_id");--> statement-breakpoint
CREATE INDEX "goals_owner_idx" ON "goals" ("owner_member_id");--> statement-breakpoint
CREATE INDEX "goals_due_update_idx" ON "goals" ("next_update_due");--> statement-breakpoint
ALTER TABLE "goal_milestones" ADD CONSTRAINT "goal_milestones_goal_id_goals_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goal_people" ADD CONSTRAINT "goal_people_goal_id_goals_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goal_people" ADD CONSTRAINT "goal_people_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goal_stakeholder_teams" ADD CONSTRAINT "goal_stakeholder_teams_goal_id_goals_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goal_stakeholder_teams" ADD CONSTRAINT "goal_stakeholder_teams_team_id_teams_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goal_updates" ADD CONSTRAINT "goal_updates_goal_id_goals_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goal_updates" ADD CONSTRAINT "goal_updates_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goal_updates" ADD CONSTRAINT "goal_updates_author_member_id_workspace_members_id_fkey" FOREIGN KEY ("author_member_id") REFERENCES "workspace_members"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_parent_ws_fk" FOREIGN KEY ("parent_id","workspace_id") REFERENCES "goals"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_owner_ws_fk" FOREIGN KEY ("owner_member_id","workspace_id") REFERENCES "workspace_members"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_team_fk" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_creator_fk" FOREIGN KEY ("created_by_member_id") REFERENCES "workspace_members"("id") ON DELETE SET NULL;