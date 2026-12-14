-- Task 22: full-text search for Search and Ask Zehn (FR-049, FR-052).
-- Generated tsvector columns (title weighted A, text B) with GIN indexes. Only fields that every
-- permitted reader may see go in: check-in reflections and energy are never indexed.
-- Additive and idempotent.
ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "search" tsvector GENERATED ALWAYS AS (setweight(to_tsvector('english', coalesce("title", '')), 'A') || setweight(to_tsvector('english', coalesce("body", '')), 'B')) STORED;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "activities_search_idx" ON "activities" USING GIN ("search");--> statement-breakpoint
ALTER TABLE "checkins" ADD COLUMN IF NOT EXISTS "search" tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce("progress", '') || ' ' || coalesce("plan", '') || ' ' || coalesce("learning", ''))) STORED;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "checkins_search_idx" ON "checkins" USING GIN ("search");--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN IF NOT EXISTS "search" tsvector GENERATED ALWAYS AS (setweight(to_tsvector('english', coalesce("title", '')), 'A') || setweight(to_tsvector('english', coalesce("description", '')), 'B')) STORED;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "goals_search_idx" ON "goals" USING GIN ("search");--> statement-breakpoint
ALTER TABLE "goal_updates" ADD COLUMN IF NOT EXISTS "search" tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce("body", ''))) STORED;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "goal_updates_search_idx" ON "goal_updates" USING GIN ("search");--> statement-breakpoint
ALTER TABLE "learning_items" ADD COLUMN IF NOT EXISTS "search" tsvector GENERATED ALWAYS AS (setweight(to_tsvector('english', coalesce("title", '')), 'A') || setweight(to_tsvector('english', coalesce("summary", '') || ' ' || coalesce("excerpt", '') || ' ' || coalesce("notes", '') || ' ' || coalesce("author", '')), 'B')) STORED;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "learning_items_search_idx" ON "learning_items" USING GIN ("search");
