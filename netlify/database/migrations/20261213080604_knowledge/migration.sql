CREATE TABLE "discovery_dismissals" (
	"member_id" uuid,
	"key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discovery_dismissals_pkey" PRIMARY KEY("member_id","key")
);
--> statement-breakpoint
CREATE TABLE "discovery_phrases" (
	"member_id" uuid,
	"key" text,
	"text" text NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discovery_phrases_pkey" PRIMARY KEY("member_id","key")
);
--> statement-breakpoint
CREATE TABLE "expertise_optins" (
	"member_id" uuid PRIMARY KEY,
	"workspace_id" uuid NOT NULL,
	"skills" jsonb DEFAULT '[]' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "start_here_packs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"team_id" uuid,
	"scope_key" text NOT NULL,
	"intro" text,
	"intro_refs" jsonb DEFAULT '[]' NOT NULL,
	"sections" jsonb NOT NULL,
	"model" text,
	"input_hash" text NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "start_here_scope_uq" ON "start_here_packs" ("workspace_id","scope_key");--> statement-breakpoint
CREATE INDEX "start_here_team_idx" ON "start_here_packs" ("team_id");--> statement-breakpoint
ALTER TABLE "discovery_dismissals" ADD CONSTRAINT "discovery_dismissals_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "discovery_phrases" ADD CONSTRAINT "discovery_phrases_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "expertise_optins" ADD CONSTRAINT "expertise_optins_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "expertise_optins" ADD CONSTRAINT "expertise_optins_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "start_here_packs" ADD CONSTRAINT "start_here_packs_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "start_here_packs" ADD CONSTRAINT "start_here_packs_team_id_teams_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE;