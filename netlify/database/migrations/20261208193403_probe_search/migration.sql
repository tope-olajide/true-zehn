-- Task 2: prove generated tsvector columns and GIN indexes work on Netlify Database.
-- Additive and idempotent. pg_trgm is only probed (read-only) at runtime, never created here,
-- because a failing migration would block a production publish.
ALTER TABLE "platform_probes"
  ADD COLUMN IF NOT EXISTS "search" tsvector
  GENERATED ALWAYS AS (to_tsvector('english', coalesce("note", ''))) STORED;

CREATE INDEX IF NOT EXISTS "platform_probes_search_idx" ON "platform_probes" USING GIN ("search");
