CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"role" text DEFAULT 'member' NOT NULL,
	"team_id" uuid,
	"note" text,
	"max_uses" integer DEFAULT 1 NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_reset_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"parent_team_id" uuid,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"visibility" text DEFAULT 'open' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "avatar_key" text;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "timezone" text;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "locale" text;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "working_hours" jsonb;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "job_role" text;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "manager_member_id" uuid;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "onboarded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "invites_ws_created_idx" ON "invites" ("workspace_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "password_reset_links_user_idx" ON "password_reset_links" ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_members_team_member_uq" ON "team_members" ("team_id","member_id");--> statement-breakpoint
CREATE INDEX "team_members_member_idx" ON "team_members" ("member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "teams_ws_slug_uq" ON "teams" ("workspace_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "teams_id_ws_uq" ON "teams" ("id","workspace_id");--> statement-breakpoint
CREATE INDEX "teams_parent_idx" ON "teams" ("parent_team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_members_id_ws_uq" ON "workspace_members" ("id","workspace_id");--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_team_id_teams_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_created_by_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "password_reset_links" ADD CONSTRAINT "password_reset_links_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "password_reset_links" ADD CONSTRAINT "password_reset_links_created_by_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_ws_fk" FOREIGN KEY ("team_id","workspace_id") REFERENCES "teams"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_member_ws_fk" FOREIGN KEY ("member_id","workspace_id") REFERENCES "workspace_members"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_created_by_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_parent_fk" FOREIGN KEY ("parent_team_id") REFERENCES "teams"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_manager_fk" FOREIGN KEY ("manager_member_id") REFERENCES "workspace_members"("id") ON DELETE SET NULL;