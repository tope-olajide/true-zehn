import {
  ActivityIcon,
  BookMarkedIcon,
  BrainIcon,
  ChartColumnIcon,
  HistoryIcon,
  HouseIcon,
  MessageCircleQuestionIcon,
  MessagesSquareIcon,
  PlugIcon,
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
};

export const modules: ModuleEntry[] = [
  { id: "home", label: "Home", path: "", icon: HouseIcon, group: "primary", shipped: true, keywords: ["start"] },
  { id: "brief", label: "Morning Brief", path: "today", icon: SunriseIcon, group: "primary", shipped: false, keywords: ["today", "briefing"] },
  { id: "checkins", label: "Check-ins", path: "check-ins", icon: MessagesSquareIcon, group: "primary", shipped: false },
  { id: "activity", label: "Activity", path: "activity", icon: ActivityIcon, group: "primary", shipped: false },
  { id: "goals", label: "Goal Journals", path: "goals", icon: TargetIcon, group: "primary", shipped: false, keywords: ["okr"] },
  { id: "library", label: "Library", path: "library", icon: BookMarkedIcon, group: "primary", shipped: false, keywords: ["reading"] },
  { id: "memory", label: "Memory", path: "memory", icon: BrainIcon, group: "primary", shipped: false, keywords: ["decisions", "lessons"] },
  { id: "ask", label: "Ask Zehn", path: "ask", icon: MessageCircleQuestionIcon, group: "primary", shipped: false, keywords: ["ai", "question"] },
  { id: "insights", label: "Insights", path: "insights", icon: ChartColumnIcon, group: "primary", shipped: false },
  { id: "recaps", label: "Recaps", path: "recaps", icon: HistoryIcon, group: "primary", shipped: false, keywords: ["year in review"] },
  { id: "people", label: "Teams & People", path: "people", icon: UsersIcon, group: "secondary", shipped: false },
  { id: "integrations", label: "Integrations", path: "integrations", icon: PlugIcon, group: "secondary", shipped: false },
  { id: "settings", label: "Settings", path: "settings", icon: SettingsIcon, group: "secondary", shipped: false },
];

export function shippedModules(group?: ModuleEntry["group"]): ModuleEntry[] {
  return modules.filter((m) => m.shipped && (!group || m.group === group));
}

export function moduleHref(workspaceSlug: string, m: Pick<ModuleEntry, "path">): string {
  return m.path ? `/w/${workspaceSlug}/${m.path}` : `/w/${workspaceSlug}`;
}
