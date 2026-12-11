"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { moduleHref, shippedModules } from "@/modules/registry";
import type { ShellUser, ShellWorkspace } from "./types";
import { UserMenu } from "./user-menu";
import { WorkspaceSwitcher } from "./workspace-switcher";

function NavGroup({ label, slug, group }: { label: string; slug: string; group: "primary" | "secondary" }) {
  const pathname = usePathname();
  const items = shippedModules(group);
  if (items.length === 0) return null;
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((m) => {
            const href = moduleHref(slug, m);
            const active = m.path ? pathname.startsWith(href) : pathname === href;
            const Icon = m.icon;
            return (
              <SidebarMenuItem key={m.id}>
                <SidebarMenuButton asChild isActive={active} tooltip={m.label}>
                  <Link href={href} aria-current={active ? "page" : undefined}>
                    <Icon />
                    <span>{m.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function AppSidebar({
  user,
  workspace,
  workspaces,
}: {
  user: ShellUser;
  workspace: ShellWorkspace;
  workspaces: ShellWorkspace[];
}) {
  return (
    <Sidebar collapsible="icon" aria-label="Workspace navigation">
      <SidebarHeader>
        <WorkspaceSwitcher current={workspace} workspaces={workspaces} />
      </SidebarHeader>
      <SidebarContent>
        <NavGroup label="Workspace" slug={workspace.slug} group="primary" />
        <NavGroup label="Organize" slug={workspace.slug} group="secondary" />
      </SidebarContent>
      <SidebarFooter>
        <UserMenu user={user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
