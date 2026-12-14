import { date, foreignKey, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { projects } from "./activity";
import { user } from "./auth";
import { teams, workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const memoryTypes = ["decision", "lesson", "process", "context"] as const;
export type MemoryType = (typeof memoryTypes)[number];
export type MemoryFields = Record<string, string>;

/**
 * Memory (FR-048, FR-052): curated decisions, lessons, processes and context. Nothing becomes a
 * memory automatically; every record is written or converted by a person. A generated `search`
 * tsvector column with a GIN index (added by hand in the migration) powers full-text search.
 */
export const memoryRecords = pgTable(
  "memory_records",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    type: text().$type<MemoryType>().notNull(),
    title: text().notNull(),
    fields: jsonb().$type<MemoryFields>().notNull().default({}),
    body: text().notNull().default(""), // the fields as plain text (search, AI, exports)
    ownerMemberId: uuid("owner_member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    visibility: text().$type<"private" | "team" | "workspace">().notNull().default("team"),
    topics: jsonb().$type<string[]>().notNull().default([]),
    decidedOn: date("decided_on"),
    reviewOn: date("review_on"),
    status: text().$type<"active" | "superseded" | "archived">().notNull().default("active"),
    supersedesId: uuid("supersedes_id"),
    sourceType: text("source_type"), // activity | learning | goal | ask (Task 22)
    sourceId: uuid("source_id"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("memory_ws_idx").on(t.workspaceId, t.status, t.createdAt.desc()),
    index("memory_supersedes_idx").on(t.supersedesId),
    index("memory_source_idx").on(t.sourceType, t.sourceId),
    foreignKey({ columns: [t.supersedesId], foreignColumns: [t.id], name: "memory_supersedes_fk" }).onDelete("set null"),
  ],
);

export const evidenceTypes = ["activity", "learning", "goal"] as const;
export type EvidenceType = (typeof evidenceTypes)[number];

/** Records that back a memory. Shown to a reader only if they can see the record itself. */
export const memoryEvidence = pgTable(
  "memory_evidence",
  {
    id: uuid().primaryKey().defaultRandom(),
    memoryId: uuid("memory_id")
      .notNull()
      .references(() => memoryRecords.id, { onDelete: "cascade" }),
    type: text().$type<EvidenceType>().notNull(),
    refId: uuid("ref_id").notNull(),
    note: text(),
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("memory_evidence_memory_idx").on(t.memoryId), index("memory_evidence_ref_idx").on(t.type, t.refId)],
);
