"use client";

import type { ReactNode } from "react";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { AppSidebar } from "./app-sidebar";
import { JumpMenu } from "./jump-menu";
import { ThemeToggle } from "./theme-toggle";
import type { ShellUser, ShellWorkspace } from "./types";
import { DemoBanner } from "./demo-banner";
import { CaptureDialog } from "@/components/activity/capture-dialog";
import { NotificationBell } from "@/components/notifications/bell";
import { can } from "@/server/authz/policy";

export function AppShell({
  user,
  workspace,
  workspaces,
  children,
}: {
  user: ShellUser;
  workspace: ShellWorkspace;
  workspaces: ShellWorkspace[];
  children: ReactNode;
}) {
  return (
    <SidebarProvider>
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <AppSidebar user={user} workspace={workspace} workspaces={workspaces} />
      <SidebarInset>
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-4">
          <SidebarTrigger aria-label="Toggle navigation" />
          <Separator orientation="vertical" className="mx-1 h-5" />
          <JumpMenu user={user} workspace={workspace} workspaces={workspaces} />
          <div className="ml-auto flex items-center gap-1">
            <CaptureDialog slug={workspace.slug} canWrite={can(workspace.role, "content.write")} />
            <NotificationBell slug={workspace.slug} />
            <ThemeToggle />
          </div>
        </header>
        {workspace.isDemo ? <DemoBanner /> : null}
        <main id="content" className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:py-8">
          {children}
        </main>
      </SidebarInset>
      <Toaster position="bottom-right" />
    </SidebarProvider>
  );
}
