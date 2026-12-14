import { CrownIcon, EyeIcon, ShieldIcon, UserIcon, UsersIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { roleLabels } from "@/server/authz/policy";
import type { WorkspaceRole } from "@/server/db/schema/workspace";

const icons: Record<WorkspaceRole, LucideIcon> = {
  owner: CrownIcon,
  admin: ShieldIcon,
  team_lead: UsersIcon,
  member: UserIcon,
  read_only: EyeIcon,
};

export function RoleBadge({ role }: { role: WorkspaceRole }) {
  const Icon = icons[role];
  return (
    <Badge variant={role === "owner" || role === "admin" ? "secondary" : "outline"}>
      <Icon data-icon="inline-start" aria-hidden />
      {roleLabels[role]}
    </Badge>
  );
}
