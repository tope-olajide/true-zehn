CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"actor_member_id" uuid NOT NULL,
	"team_id" uuid,
	"project_id" uuid,
	"source" text DEFAULT 'manual' NOT NULL,
	"external_id" text,
	"url" text,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"visibility" text DEFAULT 'team' NOT NULL,
	"assignee_member_id" uuid,
	"due_on" date,
	"resolved_at" timestamp with time zone,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"idempotency_key" text NOT NULL,
	"metadata" jsonb DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "brief_item_states" (
	"member_id" uuid NOT NULL,
	"activity_id" uuid NOT NULL,
	"state" text NOT NULL,
	"reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "focus_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"text" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"team_id" uuid,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "record_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"from_type" text NOT NULL,
	"from_id" uuid NOT NULL,
	"to_type" text NOT NULL,
	"to_id" uuid NOT NULL,
	"link_type" text NOT NULL,
	"suggested_by" text,
	"confirmed_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "activities_ws_idem_uq" ON "activities" ("workspace_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "activities_id_ws_uq" ON "activities" ("id","workspace_id");--> statement-breakpoint
CREATE INDEX "activities_ws_occurred_idx" ON "activities" ("workspace_id","occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "activities_assignee_idx" ON "activities" ("assignee_member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "brief_item_states_pk" ON "brief_item_states" ("member_id","activity_id");--> statement-breakpoint
CREATE INDEX "focus_items_member_idx" ON "focus_items" ("member_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_ws_slug_uq" ON "projects" ("workspace_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_id_ws_uq" ON "projects" ("id","workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "record_links_uq" ON "record_links" ("workspace_id","from_type","from_id","to_type","to_id","link_type");--> statement-breakpoint
CREATE INDEX "record_links_to_idx" ON "record_links" ("workspace_id","to_type","to_id");--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_actor_ws_fk" FOREIGN KEY ("actor_member_id","workspace_id") REFERENCES "workspace_members"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_team_fk" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_project_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_assignee_fk" FOREIGN KEY ("assignee_member_id") REFERENCES "workspace_members"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "brief_item_states" ADD CONSTRAINT "brief_item_states_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "brief_item_states" ADD CONSTRAINT "brief_item_states_activity_id_activities_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "activities"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "focus_items" ADD CONSTRAINT "focus_items_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "focus_items" ADD CONSTRAINT "focus_items_member_ws_fk" FOREIGN KEY ("member_id","workspace_id") REFERENCES "workspace_members"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_team_id_teams_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "record_links" ADD CONSTRAINT "record_links_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "record_links" ADD CONSTRAINT "record_links_created_by_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL;