import { sql } from "drizzle-orm";
import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Task 2 platform probes. Rows prove the database, migrations, full-text search
 * and transactions work on the deployed plan. Kept after Task 2 for Platform Health.
 */
export const platformProbes = pgTable(
  "platform_probes",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: text().notNull(),
    note: text().notNull().default(""),
    value: integer().notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("platform_probes_kind_idx").on(t.kind, t.createdAt.desc())],
);

export const probeSearchSql = sql`to_tsvector('english', note)`;
