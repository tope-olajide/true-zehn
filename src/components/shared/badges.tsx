import {
  BotIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  CircleDotIcon,
  ArchiveIcon,
  AlertTriangleIcon,
  OctagonAlertIcon,
  FlaskConicalIcon,
  RadioIcon,
  PencilLineIcon,
  SparklesIcon,
  LockIcon,
  UsersIcon,
  Building2Icon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";

type BadgeVariant = ComponentProps<typeof Badge>["variant"];
type Def = { label: string; icon: LucideIcon; variant: BadgeVariant };

// Status always pairs color with text and an icon (never color alone).
export const goalStatuses = {
  not_started: { label: "Not started", icon: CircleDashedIcon, variant: "muted" },
  on_track: { label: "On track", icon: CircleDotIcon, variant: "success" },
  at_risk: { label: "At risk", icon: AlertTriangleIcon, variant: "attention" },
  off_track: { label: "Off track", icon: OctagonAlertIcon, variant: "destructive" },
  completed: { label: "Completed", icon: CheckCircle2Icon, variant: "info" },
  archived: { label: "Archived", icon: ArchiveIcon, variant: "outline" },
} satisfies Record<string, Def>;
export type GoalStatus = keyof typeof goalStatuses;

export const sources = {
  sample: { label: "Sample", icon: FlaskConicalIcon, variant: "sample" },
  live: { label: "Live", icon: RadioIcon, variant: "success" },
  manual: { label: "Manual", icon: PencilLineIcon, variant: "outline" },
  ai: { label: "AI", icon: SparklesIcon, variant: "ai" },
  agent: { label: "Agent", icon: BotIcon, variant: "agent" },
} satisfies Record<string, Def>;
export type Source = keyof typeof sources;

export const visibilities = {
  private: { label: "Private", icon: LockIcon, variant: "outline" },
  team: { label: "Team", icon: UsersIcon, variant: "outline" },
  workspace: { label: "Workspace", icon: Building2Icon, variant: "outline" },
} satisfies Record<string, Def>;
export type Visibility = keyof typeof visibilities;

function DefBadge({ def, label }: { def: Def; label?: string }) {
  const Icon = def.icon;
  return (
    <Badge variant={def.variant}>
      <Icon data-icon="inline-start" aria-hidden />
      {label ?? def.label}
    </Badge>
  );
}

export function StatusBadge({ status }: { status: GoalStatus }) {
  return <DefBadge def={goalStatuses[status]} />;
}

export function SourceBadge({ source, label }: { source: Source; label?: string }) {
  return <DefBadge def={sources[source]} label={label} />;
}

export function VisibilityBadge({ visibility }: { visibility: Visibility }) {
  return <DefBadge def={visibilities[visibility]} />;
}

/** Agent work is always labelled as such. */
export function AgentBadge() {
  return <DefBadge def={sources.agent} />;
}
