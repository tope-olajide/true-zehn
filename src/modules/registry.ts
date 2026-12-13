import {
  ActivityIcon,
  BookMarkedIcon,
  BrainIcon,
  ChartColumnIcon,
  FolderKanbanIcon,
  HistoryIcon,
  HouseIcon,
  MessageCircleQuestionIcon,
  MessagesSquareIcon,
  PlugIcon,
  SearchIcon,
  CompassIcon,
  RepeatIcon,
  SettingsIcon,
  SunriseIcon,
  TargetIcon,
  UsersIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/**
 * Module registry (docs/architecture.md §3). Navigation and the jump menu read this list, and only
 * modules marked `shipped` appear. That flag is the production cut line: a module is flipped to
 * shipped in the task that finishes it.
 */
export type ModuleEntry = {
  id: string;
  label: string;
  /** Path under /w/[workspace]. Empty string is the workspace home. */
  path: string;
  icon: LucideIcon;
  group: "primary" | "secondary";
  shipped: boolean;
  /** Extra words for the jump menu search. */
  keywords?: string[];
  /**
   * Onboarding step this module adds (docs/ui-ux-spec.md §5.2). Shown only once the module ships;
   * the step's form is registered in components/onboarding/module-steps.tsx under the same id.
   */
  onboarding?: { id: string; title: string; order: number };
};

export const modules: ModuleEntry[] = [
  { id: "home", label: "Home", path: "", icon: HouseIcon, group: "primary", shipped: true, keywords: ["start"] },
  {
    id: "brief",
    label: "Morning Brief",
    path: "today",
    icon: SunriseIcon,
    group: "primary",
    shipped: true,
    keywords: ["today", "briefing", "attention", "focus"],
    onboarding: { id: "routine", title: "Your morning routine", order: 50 },
  },
  { id: "checkins", label: "Check-ins", path: "check-ins", icon: MessagesSquareIcon, group: "primary", shipped: true, keywords: ["standup", "daily", "blockers", "plan"] },
  { id: "activity", label: "Activity", path: "activity", icon: ActivityIcon, group: "primary", shipped: true, keywords: ["feed", "timeline", "filters"] },
  { id: "projects", label: "Projects", path: "projects", icon: FolderKanbanIcon, group: "secondary", shipped: true, keywords: ["project"] },
  {
    id: "goals",
    label: "Goal Journals",
    path: "goals",
    icon: TargetIcon,
    group: "primary",
    shipped: true,
    keywords: ["okr", "objectives", "key results"],
    onboarding: { id: "goal", title: "Add a goal", order: 70 },
  },
  {
    id: "library",
    label: "Library",
    path: "library",
    icon: BookMarkedIcon,
    group: "primary",
    shipped: true,
    keywords: ["reading", "learning", "articles", "books", "highlights"],
    onboarding: { id: "learned", title: "Capture something learned", order: 80 },
  },
  { id: "memory", label: "Memory", path: "memory", icon: BrainIcon, group: "primary", shipped: true, keywords: ["decisions", "lessons", "process", "history"] },
  { id: "ask", label: "Ask Zehn", path: "ask", icon: MessageCircleQuestionIcon, group: "primary", shipped: true, keywords: ["ai", "question", "answer", "why"] },
  { id: "knowledge", label: "Team knowledge", path: "knowledge", icon: CompassIcon, group: "secondary", shipped: true, keywords: ["start here", "onboarding pack", "blockers", "radar", "expertise", "who knows"] },
  { id: "questions", label: "Standing Questions", path: "questions", icon: RepeatIcon, group: "secondary", shipped: true, keywords: ["recurring", "scheduled question", "1:1", "one on one"] },
  { id: "search", label: "Search", path: "search", icon: SearchIcon, group: "secondary", shipped: true, keywords: ["find", "full text"] },
  { id: "insights", label: "Insights", path: "insights", icon: ChartColumnIcon, group: "primary", shipped: true, keywords: ["trends", "analytics", "metrics", "dashboard", "experiment"] },
  { id: "recaps", label: "Recaps", path: "recaps", icon: HistoryIcon, group: "primary", shipped: true, keywords: ["year in review"] },
  {
    id: "people",
    label: "Teams & People",
    path: "people",
    icon: UsersIcon,
    group: "secondary",
    shipped: true,
    keywords: ["teams", "members", "directory", "org"],
  },
  {
    id: "integrations",
    label: "Integrations",
    path: "integrations",
    icon: PlugIcon,
    group: "secondary",
    shipped: true,
    keywords: ["github", "connect", "sources"],
    // The "Connect a source" onboarding step (order 60) needs its form in components/onboarding; added with more providers.
  },
  {
    id: "settings",
    label: "Settings",
    path: "settings",
    icon: SettingsIcon,
    group: "secondary",
    shipped: true,
    keywords: ["profile", "members", "roles", "invites", "audit", "workspace"],
  },
];

/** Core onboarding steps (always present) plus steps from shipped modules, in order. */
export type OnboardingStep = { id: string; title: string; order: number; adminOnly?: boolean };

const coreSteps: OnboardingStep[] = [
  { id: "workspace", title: "Workspace", order: 10, adminOnly: true },
  { id: "team", title: "Team", order: 20 },
  { id: "role", title: "Your role", order: 30 },
  { id: "profile", title: "About you", order: 40 },
  { id: "done", title: "Done", order: 1000 },
];

export function onboardingSteps({ includeWorkspace }: { includeWorkspace: boolean }): OnboardingStep[] {
  const fromModules: OnboardingStep[] = modules.filter((m) => m.shipped && m.onboarding).map((m) => m.onboarding!);
  return [...coreSteps, ...fromModules]
    .filter((s) => includeWorkspace || !s.adminOnly)
    .sort((a, b) => a.order - b.order);
}

export function shippedModules(group?: ModuleEntry["group"]): ModuleEntry[] {
  return modules.filter((m) => m.shipped && (!group || m.group === group));
}

export function moduleHref(workspaceSlug: string, m: Pick<ModuleEntry, "path">): string {
  return m.path ? `/w/${workspaceSlug}/${m.path}` : `/w/${workspaceSlug}`;
}
