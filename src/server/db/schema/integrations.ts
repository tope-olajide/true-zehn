import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { teams, workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Instance-level integration apps the owner creates in Admin (FR-093). `secrets` is AES-256-GCM
 * ciphertext of a JSON object (private key, webhook secret, client secret); never returned to clients.
 */
export const integrationApps = pgTable("integration_apps", {
  provider: text().primaryKey(), // github
  appId: text("app_id").notNull(),
  slug: text().notNull(),
  name: text().notNull(),
  htmlUrl: text("html_url").notNull(),
  secrets: text().notNull(),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type ConnectionRepo = { id: number; fullName: string; private: boolean; defaultBranch: string };
/** Which workspace-visible records a shared Slack or Teams channel receives. */
export type ChannelEvents = { decisions: boolean; shipped: boolean };
/** `connector` holds generic connector state (site URL, webhook ids, refresh times, export parent). */
export type ConnectionConfig = { channel?: string; events?: ChannelEvents; connector?: Record<string, unknown> & { extra?: Record<string, string> } };

/** A workspace's connection to a provider installation (one GitHub installation per workspace). */
export const integrationConnections = pgTable(
  "integration_connections",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text().notNull(),
    installationId: text("installation_id").notNull(),
    accountLogin: text("account_login").notNull(),
    repos: jsonb().$type<ConnectionRepo[]>().notNull().default([]),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    botMemberId: uuid("bot_member_id").references(() => workspaceMembers.id, { onDelete: "set null" }),
    // Slack and Teams: encrypted tokens or webhook URLs (AES-256-GCM JSON), and non-secret settings.
    secrets: text(),
    config: jsonb().$type<ConnectionConfig>().notNull().default({}),
    status: text().$type<"active" | "error">().notNull().default("active"),
    lastSyncAt: ts("last_sync_at"),
    lastError: text("last_error"),
    connectedBy: text("connected_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("integration_connections_ws_provider_uq").on(t.workspaceId, t.provider), index("integration_connections_install_idx").on(t.provider, t.installationId)],
);

/** Maps a provider account (GitHub login) to a workspace member (member mapping). */
export const memberIdentityLinks = pgTable(
  "member_identity_links",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text().notNull(),
    externalLogin: text("external_login").notNull(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("member_identity_links_uq").on(t.workspaceId, t.provider, t.externalLogin)],
);

export const syncRuns = pgTable(
  "sync_runs",
  {
    id: uuid().primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => integrationConnections.id, { onDelete: "cascade" }),
    kind: text().$type<"backfill" | "webhooks" | "manual">().notNull(),
    status: text().$type<"running" | "ok" | "error">().notNull().default("running"),
    inserted: integer().notNull().default(0),
    skipped: integer().notNull().default(0),
    error: text(),
    startedAt: ts("started_at").notNull().defaultNow(),
    finishedAt: ts("finished_at"),
  },
  (t) => [index("sync_runs_conn_idx").on(t.connectionId, t.startedAt.desc())],
);
