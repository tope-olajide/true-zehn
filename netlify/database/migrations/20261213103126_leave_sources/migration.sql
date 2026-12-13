ALTER TABLE "leave_periods" ADD COLUMN "source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_periods" ADD COLUMN "external_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "leave_periods_source_uq" ON "leave_periods" ("member_id","source","external_id");