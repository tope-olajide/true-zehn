/**
 * Notification type registry (FR-078). Each type belongs to a category (preferences are set per
 * category and channel) and to a module; types appear in preferences only once their module ships.
 * Function-safe: no framework imports.
 */
export const CHANNELS = ["in_app", "push", "email", "teams", "slack"] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_LABELS: Record<Channel, string> = { in_app: "In TrueZehn", push: "Browser push", email: "Email", teams: "Microsoft Teams", slack: "Slack" };

export const CATEGORIES = {
  needs_you: { label: "Needs you", description: "Blockers waiting on you, action items assigned to you, and comments that mention you.", interrupt: true },
  team_work: { label: "Team work", description: "Decisions, agent work and goal updates in your teams.", interrupt: false },
  people: { label: "People and teams", description: "You were added to a team or a goal, or your role changed.", interrupt: false },
  integrations: { label: "Integrations", description: "A connected tool stopped syncing (admins).", interrupt: true },
  routine: { label: "Briefs and reminders", description: "Your Morning Brief is ready, check-in and goal update reminders, weekly planning.", interrupt: true },
} as const;
export type Category = keyof typeof CATEGORIES;

export type NotificationType = {
  id: string;
  category: Category;
  module: string;
  label: string;
};

export const NOTIFICATION_TYPES = [
  { id: "blocker.waiting_on_you", category: "needs_you", module: "checkins", label: "Someone is waiting on you" },
  { id: "action.assigned", category: "needs_you", module: "brief", label: "Action item assigned to you" },
  { id: "comment.mention", category: "needs_you", module: "activity", label: "Someone mentioned you in a comment" },
  { id: "comment.reply", category: "team_work", module: "activity", label: "A reply to your comment" },
  { id: "decision.recorded", category: "team_work", module: "activity", label: "Decision recorded in your team" },
  { id: "agent.activity", category: "team_work", module: "activity", label: "An agent shipped something in your team" },
  { id: "team.added", category: "people", module: "people", label: "You were added to a team" },
  { id: "role.changed", category: "people", module: "settings", label: "Your role changed" },
  { id: "integration.problem", category: "integrations", module: "integrations", label: "An integration needs attention" },
  { id: "brief.ready", category: "routine", module: "brief", label: "Your Morning Brief is ready" },
  { id: "brief.not_viewed", category: "routine", module: "brief", label: "Your Morning Brief is waiting" },
  { id: "checkin.due", category: "routine", module: "checkins", label: "Time to check in" },
  { id: "weekly.planning", category: "routine", module: "brief", label: "Plan your week" },
  { id: "goal.update", category: "team_work", module: "goals", label: "An update on a goal you follow" },
  { id: "goal.added", category: "people", module: "goals", label: "You were made a goal's owner or contributor" },
  { id: "recap.ready", category: "routine", module: "recaps", label: "Your recap is ready" },
  { id: "standing.answer", category: "routine", module: "questions", label: "An answer to a standing question" },
  { id: "goal.update_due", category: "routine", module: "goals", label: "A goal update is due" },
  { id: "memory.recorded", category: "team_work", module: "memory", label: "A decision or lesson was recorded in your team" },
  { id: "learning.shared", category: "team_work", module: "library", label: "A teammate shared to the library" },
] as const satisfies readonly NotificationType[];
export type NotificationTypeId = (typeof NOTIFICATION_TYPES)[number]["id"];

export function typeInfo(id: string): NotificationType | undefined {
  return NOTIFICATION_TYPES.find((t) => t.id === id);
}

