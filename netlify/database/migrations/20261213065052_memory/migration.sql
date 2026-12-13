CREATE TABLE "memory_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"memory_id" uuid NOT NULL,
	"type" text NOT NULL,
	"ref_id" uuid NOT NULL,
	"note" text,
	"added_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "memory_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"fields" jsonb DEFAULT '{}' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"team_id" uuid,
	"project_id" uuid,
	"visibility" text DEFAULT 'team' NOT NULL,
	"topics" jsonb DEFAULT '[]' NOT NULL,
	"decided_on" date,
	"review_on" date,
	"status" text DEFAULT 'active' NOT NULL,
	"supersedes_id" uuid,
	"source_type" text,
	"source_id" uuid,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "memory_evidence_memory_idx" ON "memory_evidence" ("memory_id");--> statement-breakpoint
CREATE INDEX "memory_evidence_ref_idx" ON "memory_evidence" ("type","ref_id");--> statement-breakpoint
CREATE INDEX "memory_ws_idx" ON "memory_records" ("workspace_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "memory_supersedes_idx" ON "memory_records" ("supersedes_id");--> statement-breakpoint
CREATE INDEX "memory_source_idx" ON "memory_records" ("source_type","source_id");--> statement-breakpoint
ALTER TABLE "memory_evidence" ADD CONSTRAINT "memory_evidence_memory_id_memory_records_id_fkey" FOREIGN KEY ("memory_id") REFERENCES "memory_records"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "memory_evidence" ADD CONSTRAINT "memory_evidence_added_by_user_id_fkey" FOREIGN KEY ("added_by") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "memory_records" ADD CONSTRAINT "memory_records_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "memory_records" ADD CONSTRAINT "memory_records_owner_member_id_workspace_members_id_fkey" FOREIGN KEY ("owner_member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "memory_records" ADD CONSTRAINT "memory_records_team_id_teams_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "memory_records" ADD CONSTRAINT "memory_records_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "memory_records" ADD CONSTRAINT "memory_records_created_by_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "memory_records" ADD CONSTRAINT "memory_supersedes_fk" FOREIGN KEY ("supersedes_id") REFERENCES "memory_records"("id") ON DELETE SET NULL;--> statement-breakpoint
-- Full-text search (FR-052): generated tsvector, weighted title > body, with a GIN index.
ALTER TABLE "memory_records" ADD COLUMN IF NOT EXISTS "search" tsvector GENERATED ALWAYS AS (setweight(to_tsvector('english', coalesce("title", '')), 'A') || setweight(to_tsvector('english', coalesce("body", '')), 'B')) STORED;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "memory_records_search_idx" ON "memory_records" USING GIN ("search");
