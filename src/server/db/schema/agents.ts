import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const AGENT_SCOPES = ["checkins:write", "activities:write"] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];
/** People's own capture tokens (browser extension) can only save to their Library. */
export const CAPTURE_SCOPE = "library:write" as const;
/** Public API keys (FR-055, FR-068): act as the person who made them, never beyond their own access. */
export const API_SCOPES = ["activities:read", "activities:write", "goals:read", "goals:write", "memory:read", "sources:write"] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export type TokenScopeValue = AgentScope | typeof CAPTURE_SCOPE | ApiScope;

/** Agent teammates (FR-099): who created each agent and what it's for. The member row holds its role. */
export const agents = pgTable(
  "agents",
  {
    memberId: uuid("member_id")
      .primaryKey()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    description: text(),
    createdByMemberId: uuid("created_by_member_id").references(() => workspaceMembers.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("agents_ws_idx").on(t.workspaceId)],
);

/** Personal access tokens for agents, and capture tokens for people (Library only). Only the SHA-256 hash is stored; the token is shown once. */
export const personalAccessTokens = pgTable(
  "personal_access_tokens",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    name: text().notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    prefix: text().notNull(),
    scopes: jsonb().$type<TokenScopeValue[]>().notNull(),
    expiresAt: ts("expires_at").notNull(),
    lastUsedAt: ts("last_used_at"),
    revokedAt: ts("revoked_at"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("pat_member_idx").on(t.memberId)],
);
