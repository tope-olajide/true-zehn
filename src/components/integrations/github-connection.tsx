"use client";

import { GitPullRequestIcon, RefreshCwIcon, UnplugIcon } from "lucide-react";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { disconnectAction, installAction, mapAction, syncAction, teamAction } from "@/server/github/actions";
import type { ActionResult } from "@/server/errors";

type R = ActionResult & { url?: string; message?: string };

function useNotify(state: R, ok?: string) {
  useEffect(() => {
    if (state.error) toast.error(state.error);
    else if (state.ok && (state.message || ok)) toast.success(state.message ?? ok!);
  }, [state, ok]);
}

export function ConnectGithubButton({ slug, label = "Connect GitHub" }: { slug: string; label?: string }) {
  const [state, action] = useActionState<R, FormData>(installAction, {});
  useEffect(() => {
    if (state.url) window.location.assign(state.url);
    else if (state.error) toast.error(state.error);
  }, [state]);
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <PendingButton pendingLabel="Opening GitHub…">
        <GitPullRequestIcon data-icon="inline-start" />
        {label}
      </PendingButton>
    </form>
  );
}

export function SyncNowButton({ slug }: { slug: string }) {
  const [state, action] = useActionState<R, FormData>(syncAction, {});
  useNotify(state);
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <PendingButton variant="outline" size="sm" pendingLabel="Starting…">
        <RefreshCwIcon data-icon="inline-start" />
        Sync now
      </PendingButton>
    </form>
  );
}

export function MapLoginRow({ slug, login, count, memberId, people }: { slug: string; login: string; count: number; memberId: string | null; people: { memberId: string; name: string }[] }) {
  const [state, action] = useActionState<R, FormData>(mapAction, {});
  useNotify(state);
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <a href={`https://github.com/${login}`} target="_blank" rel="noreferrer noopener" className="w-40 truncate font-mono text-sm underline-offset-4 hover:underline">
        @{login}
      </a>
      <span className="w-20 text-xs text-muted-foreground">{count} items</span>
      <form action={action} className="flex flex-1 items-center gap-2">
        <WorkspaceField slug={slug} />
        <input type="hidden" name="login" value={login} />
        <NativeSelect size="sm" name="memberId" defaultValue={memberId ?? ""} aria-label={`TrueZehn member for @${login}`} className="min-w-48">
          <NativeSelectOption value="">Not mapped (shown as GitHub)</NativeSelectOption>
          {people.map((p) => (
            <NativeSelectOption key={p.memberId} value={p.memberId}>
              {p.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <PendingButton variant="outline" size="sm">
          Save
        </PendingButton>
      </form>
    </li>
  );
}

export function TeamSelect({ slug, teamId, teams }: { slug: string; teamId: string | null; teams: { id: string; name: string }[] }) {
  const [state, action] = useActionState<R, FormData>(teamAction, {});
  useNotify(state, "Team saved");
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <WorkspaceField slug={slug} />
      <label className="flex flex-col gap-1 text-sm font-medium">
        Team for GitHub work
        <NativeSelect name="teamId" defaultValue={teamId ?? ""}>
          <NativeSelectOption value="">No team (workspace-wide)</NativeSelectOption>
          {teams.map((t) => (
            <NativeSelectOption key={t.id} value={t.id}>
              {t.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      <PendingButton variant="outline" size="sm">
        Save
      </PendingButton>
    </form>
  );
}

export function DisconnectButton({ slug }: { slug: string }) {
  const [state, action] = useActionState<R, FormData>(disconnectAction, {});
  useNotify(state, "GitHub disconnected");
  return (
    <form action={action} onSubmit={(e) => !confirm("Disconnect GitHub? New work stops arriving; activity already imported stays.") && e.preventDefault()}>
      <WorkspaceField slug={slug} />
      <PendingButton variant="ghost" size="sm" className="text-destructive">
        <UnplugIcon data-icon="inline-start" />
        Disconnect
      </PendingButton>
    </form>
  );
}
