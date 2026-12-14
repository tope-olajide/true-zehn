import { index, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { teams, workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

/** Discoveries a person dismissed (FR-053). The key names the rule and the records involved. */
export const discoveryDismissals = pgTable(
  "discovery_dismissals",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    key: text().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.key] })],
);

/** AI phrasing of a discovery, cached per person and key so it's written once (phraseDiscovery). */
export const discoveryPhrases = pgTable(
  "discovery_phrases",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    key: text().notNull(),
    text: text().notNull(),
    model: text().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.key] })],
);

/** Expertise map is opt-in (FR-103): only people with a row here appear, with what they chose to add. */
export const expertiseOptins = pgTable("expertise_optins", {
  memberId: uuid("member_id")
    .primaryKey()
    .references(() => workspaceMembers.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  skills: jsonb().$type<string[]>().notNull().default([]),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type PackSection = { key: string; title: string; items: { type: string; id: string; title: string; detail: string | null }[] };

/** "Start here" pack for newcomers, per team or for the whole workspace (generateStartHerePack). */
export const startHerePacks = pgTable(
  "start_here_packs",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
    scopeKey: text("scope_key").notNull(), // "workspace" or the team id
    intro: text(),
    introRefs: jsonb("intro_refs").$type<{ ref: string; type: string; id: string }[]>().notNull().default([]),
    sections: jsonb().$type<PackSection[]>().notNull(),
    model: text(),
    inputHash: text("input_hash").notNull(),
    generatedAt: ts("generated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("start_here_scope_uq").on(t.workspaceId, t.scopeKey), index("start_here_team_idx").on(t.teamId)],
);
