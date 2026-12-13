"use client";

import {
  LogOutIcon,
  MoonIcon,
  PlusIcon,
  SearchIcon,
  ShieldIcon,
  SunIcon,
  UserRoundIcon,
  LayersIcon,
  PencilLineIcon,
  BellIcon,
  UsersIcon,
  FolderKanbanIcon,
  TargetIcon,
} from "lucide-react";
import { jumpTargetsAction } from "@/server/activity/feed-actions";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { moduleHref, shippedModules } from "@/modules/registry";
import { openCapture } from "@/components/activity/capture-dialog";
import { can } from "@/server/authz/policy";
import { signOutAction } from "@/server/auth/actions";
import type { ShellUser, ShellWorkspace } from "./types";

/** Jump menu (Ctrl/Cmd+K): go to any shipped module, switch workspace, and run quick actions. */
export function JumpMenu({
  user,
  workspace,
  workspaces,
}: {
  user: ShellUser;
  workspace: ShellWorkspace;
  workspaces: ShellWorkspace[];
}) {
  const [open, setOpen] = useState(false);
  const [targets, setTargets] = useState<Awaited<ReturnType<typeof jumpTargetsAction>> | null>(null);
  const router = useRouter();

  // People, teams and projects load the first time the menu opens, so page views stay light.
  useEffect(() => {
    if (!open || targets) return;
    let live = true;
    jumpTargetsAction(workspace.slug).then((t) => live && setTargets(t));
    return () => {
      live = false;
    };
  }, [open, targets, workspace.slug]);
  const { resolvedTheme, setTheme } = useTheme();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <Button
        variant="outline"
        className="w-full max-w-72 justify-start gap-2 text-muted-foreground sm:w-72"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K Meta+K"
      >
        <SearchIcon data-icon="inline-start" />
        <span className="flex-1 text-left">Jump to…</span>
        <Kbd className="hidden sm:inline-flex">Ctrl K</Kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Jump menu" description="Go to a page or run an action">
        <Command>
          <CommandInput placeholder="Type a page, workspace, or action…" />
          <CommandList>
            <CommandEmpty>Nothing matches. Try another word.</CommandEmpty>
            <CommandGroup heading={workspace.name}>
              {shippedModules().map((m) => {
                const Icon = m.icon;
                return (
                  <CommandItem
                    key={m.id}
                    value={`${m.label} ${(m.keywords ?? []).join(" ")}`}
                    onSelect={() => go(moduleHref(workspace.slug, m))}
                  >
                    <Icon />
                    {m.label}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            {targets?.people.length ? (
              <CommandGroup heading="People">
                {targets.people.map((p) => (
                  <CommandItem key={p.username} value={`person ${p.name} ${p.username}`} onSelect={() => go(`/w/${workspace.slug}/people/${p.username}`)}>
                    <UserRoundIcon />
                    {p.name}
                    <CommandShortcut>@{p.username}</CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {targets?.teams.length ? (
              <CommandGroup heading="Teams">
                {targets.teams.map((t) => (
                  <CommandItem key={t.slug} value={`team ${t.name}`} onSelect={() => go(`/w/${workspace.slug}/people/teams/${t.slug}`)}>
                    <UsersIcon />
                    {t.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {targets?.projects.length ? (
              <CommandGroup heading="Projects">
                {targets.projects.map((p) => (
                  <CommandItem key={p.slug} value={`project ${p.name}`} onSelect={() => go(`/w/${workspace.slug}/projects/${p.slug}`)}>
                    <FolderKanbanIcon />
                    {p.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {targets?.goals.length ? (
              <CommandGroup heading="Goals">
                {targets.goals.map((g) => (
                  <CommandItem key={g.id} value={`goal ${g.title}`} onSelect={() => go(`/w/${workspace.slug}/goals/${g.id}`)}>
                    <TargetIcon />
                    {g.title}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {workspaces.length > 1 ? (
              <>
                <CommandSeparator />
                <CommandGroup heading="Switch workspace">
                  {workspaces
                    .filter((w) => w.id !== workspace.id)
                    .map((w) => (
                      <CommandItem key={w.id} value={`workspace ${w.name}`} onSelect={() => go(`/w/${w.slug}`)}>
                        <LayersIcon />
                        {w.name}
                      </CommandItem>
                    ))}
                </CommandGroup>
              </>
            ) : null}
            <CommandSeparator />
            <CommandGroup heading="Actions">
              {can(workspace.role, "content.write") ? (
                <CommandItem
                  value="log work capture shipped progress blocker decision plan action"
                  onSelect={() => {
                    setOpen(false);
                    openCapture();
                  }}
                >
                  <PencilLineIcon />
                  Log work
                </CommandItem>
              ) : null}
              <CommandItem value="create new workspace" onSelect={() => go("/app?new=1")}>
                <PlusIcon />
                Create workspace
              </CommandItem>
              <CommandItem
                value="toggle theme dark light"
                onSelect={() => {
                  setTheme(resolvedTheme === "light" ? "dark" : "light");
                  setOpen(false);
                }}
              >
                {resolvedTheme === "light" ? <MoonIcon /> : <SunIcon />}
                Switch to {resolvedTheme === "light" ? "dark" : "light"} theme
              </CommandItem>
              <CommandItem value="notifications inbox bell alerts" onSelect={() => go(`/w/${workspace.slug}/notifications`)}>
                <BellIcon />
                Notifications
              </CommandItem>
              <CommandItem value="account profile password sessions" onSelect={() => go("/account")}>
                <UserRoundIcon />
                Account
              </CommandItem>
              {user.isOwner ? (
                <CommandItem value="instance admin usage limits health" onSelect={() => go("/admin")}>
                  <ShieldIcon />
                  Instance admin
                </CommandItem>
              ) : null}
              <CommandItem value="sign out log out" onSelect={() => void signOutAction()}>
                <LogOutIcon />
                Sign out
                <CommandShortcut>@{user.username}</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
