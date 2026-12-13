import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { teams, workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const WEBHOOK_EVENTS = ["activity.created", "checkin.submitted", "goal.updated", "memory.recorded"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/**
 * Outbound webhooks (FR-068). An admin adds an HTTPS URL and picks events; every delivery is signed
 * with the endpoint's secret (kept encrypted so TrueZehn can sign). Only workspace-visible records
 * are ever sent.
 */
export const webhookEndpoints = pgTable(
  "webhook_endpoints",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    url: text().notNull(),
    description: text(),
    events: jsonb().$type<WebhookEvent[]>().notNull(),
    secret: text().notNull(),
    status: text().$type<"active" | "disabled">().notNull().default("active"),
    failures: integer().notNull().default(0),
    lastError: text("last_error"),
    lastSuccessAt: ts("last_success_at"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("webhook_endpoints_ws_idx").on(t.workspaceId)],
);

/** One row per event per endpoint: the payload is frozen, so retries send exactly the same bytes. */
export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: uuid().primaryKey().defaultRandom(),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => webhookEndpoints.id, { onDelete: "cascade" }),
    event: text().$type<WebhookEvent | "ping">().notNull(),
    payload: text().notNull(),
    status: text().$type<"queued" | "sent" | "failed">().notNull().default("queued"),
    attempts: integer().notNull().default(0),
    responseStatus: integer("response_status"),
    lastError: text("last_error"),
    createdAt: ts("created_at").notNull().defaultNow(),
    sentAt: ts("sent_at"),
  },
  (t) => [index("webhook_deliveries_endpoint_idx").on(t.endpointId, t.createdAt.desc())],
);

/** A field-to-field mapping from any JSON event to a TrueZehn activity (FR-031). Paths use dots. */
export type SourceMapping = {
  externalId: string;
  title: string;
  kind?: string;
  kindMap?: Record<string, string>;
  defaultKind?: "shipped" | "progress" | "decision" | "blocker" | "plan" | "action";
  url?: string;
  body?: string;
  occurredAt?: string;
  userEmail?: string;
};

/** Custom sources (FR-031): any tool can post JSON events; the mapping turns them into activity. */
export const customSources = pgTable(
  "custom_sources",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text().notNull(),
    slug: text().notNull(),
    mapping: jsonb().$type<SourceMapping>().notNull(),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    botMemberId: uuid("bot_member_id").references(() => workspaceMembers.id, { onDelete: "set null" }),
    lastEventAt: ts("last_event_at"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("custom_sources_ws_slug_uq").on(t.workspaceId, t.slug)],
);
