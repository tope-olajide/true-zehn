CREATE TABLE "standing_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"question_id" uuid NOT NULL,
	"run_id" uuid,
	"member_id" uuid NOT NULL,
	"text" text NOT NULL,
	"citations" jsonb DEFAULT '[]' NOT NULL,
	"source_keys" jsonb DEFAULT '[]' NOT NULL,
	"diff" jsonb NOT NULL,
	"status" text NOT NULL,
	"model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "standing_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"question" text NOT NULL,
	"preset_id" text,
	"scope" jsonb NOT NULL,
	"visibility" text DEFAULT 'private' NOT NULL,
	"kind" text DEFAULT 'schedule' NOT NULL,
	"time" text NOT NULL,
	"days" jsonb NOT NULL,
	"time_zone" text NOT NULL,
	"one_on_one" jsonb,
	"in_brief" boolean DEFAULT true NOT NULL,
	"enabled" integer DEFAULT 1 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"next_run_at" timestamp with time zone,
	"last_run_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "standing_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"question_id" uuid NOT NULL,
	"slot_at" timestamp with time zone NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"detail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "standing_subscribers" (
	"question_id" uuid,
	"member_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "standing_subscribers_pkey" PRIMARY KEY("question_id","member_id")
);
--> statement-breakpoint
CREATE INDEX "standing_answers_member_idx" ON "standing_answers" ("question_id","member_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "standing_questions_ws_idx" ON "standing_questions" ("workspace_id");--> statement-breakpoint
CREATE INDEX "standing_questions_next_idx" ON "standing_questions" ("next_run_at");--> statement-breakpoint
CREATE UNIQUE INDEX "standing_runs_slot_uq" ON "standing_runs" ("question_id","slot_at");--> statement-breakpoint
CREATE INDEX "standing_subscribers_member_idx" ON "standing_subscribers" ("member_id");--> statement-breakpoint
ALTER TABLE "standing_answers" ADD CONSTRAINT "standing_answers_question_id_standing_questions_id_fkey" FOREIGN KEY ("question_id") REFERENCES "standing_questions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "standing_answers" ADD CONSTRAINT "standing_answers_run_id_standing_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "standing_runs"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "standing_answers" ADD CONSTRAINT "standing_answers_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "standing_questions" ADD CONSTRAINT "standing_questions_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "standing_questions" ADD CONSTRAINT "standing_questions_owner_member_id_workspace_members_id_fkey" FOREIGN KEY ("owner_member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "standing_runs" ADD CONSTRAINT "standing_runs_question_id_standing_questions_id_fkey" FOREIGN KEY ("question_id") REFERENCES "standing_questions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "standing_subscribers" ADD CONSTRAINT "standing_subscribers_question_id_standing_questions_id_fkey" FOREIGN KEY ("question_id") REFERENCES "standing_questions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "standing_subscribers" ADD CONSTRAINT "standing_subscribers_member_id_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "workspace_members"("id") ON DELETE CASCADE;