import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const SCHEDULE_KINDS = ["brief", "checkin_reminder", "weekly_planning", "weekly_recap"] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];

/**
 * Personal schedules (FR-013, FR-081, FR-082, FR-083). `source` = "personal" once the person
 * chooses; workspace defaults only ever update rows still at "default". `version` bumps on every
 * change so earlier queued events are recognised as stale.
 */
export const schedules = pgTable(
  "schedules",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    kind: text().$type<ScheduleKind>().notNull(),
    time: text().notNull(),
    days: jsonb().$type<number[]>().notNull(),
    timeZone: text("time_zone").notNull(),
    enabled: integer().notNull().default(1),
    source: text().$type<"default" | "personal">().notNull().default("default"),
    version: integer().notNull().default(1),
    nextRunAt: ts("next_run_at"),
    lastRunAt: ts("last_run_at"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("schedules_member_kind_uq").on(t.memberId, t.kind), index("schedules_next_idx").on(t.nextRunAt)],
);

/** One row per schedule and slot: a retried or duplicated event can't run twice. */
export const scheduleRuns = pgTable(
  "schedule_runs",
  {
    id: uuid().primaryKey().defaultRandom(),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => schedules.id, { onDelete: "cascade" }),
    slotAt: ts("slot_at").notNull(),
    version: integer().notNull(),
    status: text().$type<"running" | "sent" | "skipped" | "error">().notNull().default("running"),
    detail: text(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("schedule_runs_slot_uq").on(t.scheduleId, t.slotAt), index("schedule_runs_sched_idx").on(t.scheduleId, t.createdAt.desc())],
);

/** Workspace defaults for new members' routines (never overwrite personal choices). */
export type RoutineDefaults = { briefTime: string; briefDays: number[]; planningTime: string };
export const workspaceRoutineDefaults = pgTable("workspace_routine_defaults", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  defaults: jsonb().$type<RoutineDefaults>().notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
