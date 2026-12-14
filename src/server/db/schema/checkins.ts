import { date, foreignKey, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { activities } from "./activity";
import { teams, workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export type CheckinBlocker = { text: string; waitingOnMemberId: string | null };

/**
 * One check-in per person per local day (FR-017, FR-018). `reflection` and `energy` are private:
 * only the author ever reads them (FR-021). Services select them only for the author.
 */
export const checkins = pgTable(
  "checkins",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull(),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    checkinDate: date("checkin_date").notNull(),
    status: text().$type<"submitted" | "not_working" | "snoozed">().notNull(),
    snoozedUntil: ts("snoozed_until"),
    progress: text(),
    plan: text(),
    blockers: jsonb().$type<CheckinBlocker[]>().notNull().default([]),
    learning: text(),
    reflection: text(), // private
    energy: integer(), // private, 1-5
    visibility: text().$type<"team" | "workspace">().notNull().default("team"),
    submittedAt: ts("submitted_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("checkins_member_date_uq").on(t.memberId, t.checkinDate),
    index("checkins_team_date_idx").on(t.teamId, t.checkinDate),
    foreignKey({ columns: [t.memberId, t.workspaceId], foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId], name: "checkins_member_ws_fk" }).onDelete("cascade"),
  ],
);

/** Plan items with follow-up state (FR-096): open, done, carried (to a later check-in), dropped. */
export const planItems = pgTable(
  "plan_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    checkinId: uuid("checkin_id")
      .notNull()
      .references(() => checkins.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    text: text().notNull(),
    state: text().$type<"open" | "done" | "carried" | "dropped">().notNull().default("open"),
    carriedFromId: uuid("carried_from_id"),
    position: integer().notNull().default(0),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("plan_items_checkin_idx").on(t.checkinId), index("plan_items_member_idx").on(t.memberId)],
);

/** Custom questions a team lead adds to the team's check-in (FR-020). */
export const checkinQuestions = pgTable(
  "checkin_questions",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    text: text().notNull(),
    position: integer().notNull().default(0),
    archivedAt: ts("archived_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("checkin_questions_team_idx").on(t.teamId)],
);

export const checkinAnswers = pgTable(
  "checkin_answers",
  {
    checkinId: uuid("checkin_id")
      .notNull()
      .references(() => checkins.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => checkinQuestions.id, { onDelete: "cascade" }),
    answer: text().notNull(),
  },
  (t) => [uniqueIndex("checkin_answers_uq").on(t.checkinId, t.questionId)],
);

/** Activity the author attached to a check-in (FR-019). */
export const checkinActivities = pgTable(
  "checkin_activities",
  {
    checkinId: uuid("checkin_id")
      .notNull()
      .references(() => checkins.id, { onDelete: "cascade" }),
    activityId: uuid("activity_id")
      .notNull()
      .references(() => activities.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("checkin_activities_uq").on(t.checkinId, t.activityId)],
);

export type HighlightPoint = { text: string; checkinIds: string[] };

/** AI-written Team highlights per team and day; each point links to the check-ins it summarises. */
export const teamHighlights = pgTable(
  "team_highlights",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    highlightDate: date("highlight_date").notNull(),
    points: jsonb().$type<HighlightPoint[]>().notNull(),
    model: text(),
    inputHash: text("input_hash").notNull(),
    generatedAt: ts("generated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("team_highlights_team_date_uq").on(t.teamId, t.highlightDate)],
);

export const holidays = pgTable(
  "holidays",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    holidayDate: date("holiday_date").notNull(),
    name: text().notNull(),
  },
  (t) => [uniqueIndex("holidays_ws_date_uq").on(t.workspaceId, t.holidayDate)],
);

export const leavePeriods = pgTable(
  "leave_periods",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    note: text(),
    /** "manual", or the calendar it came from ("google-calendar", "outlook-calendar"); calendar rows sync. */
    source: text().notNull().default("manual"),
    externalId: text("external_id"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("leave_periods_member_idx").on(t.memberId, t.startsOn), uniqueIndex("leave_periods_source_uq").on(t.memberId, t.source, t.externalId)],
);
