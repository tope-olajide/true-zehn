"use client";

import { ListChecksIcon, RefreshCwIcon, Trash2Icon, UnplugIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { linearDisconnectAction, linearInstallAction, linearMapAction, linearSyncAction, linearTeamAction, removeLinearAppAction, saveLinearAppAction } from "@/server/linear/actions";
import type { ActionResult } from "@/server/errors";

type R = ActionResult & { url?: string; message?: string; values?: Record<string, string> };

function useNotify(state: R, refresh = false) {
  const router = useRouter();
  const last = useRef<R | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.error && !state.fieldErrors) toast.error(state.error);
    else if (state.ok && state.message) {
      toast.success(state.message);
      if (refresh) router.refresh();
    }
  }, [state, refresh, router]);
}

/** Owner: register the Linear OAuth app (Admin → Integration apps). */
export function LinearAdmin({ configured, redirectUrl, webhookUrl }: { configured: boolean; redirectUrl: string; webhookUrl: string }) {
  const [state, save] = useActionState<R, FormData>(saveLinearAppAction, {});
  const router = useRouter();
  useNotify(state, true);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="flex items-center gap-2">
        Linear app: {configured ? <Badge variant="success">Configured</Badge> : <Badge variant="muted">Not configured</Badge>}
      </p>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-muted-foreground">
        <li>
          In Linear, open <strong className="text-foreground">Settings → API → OAuth applications → New</strong>. Name it TrueZehn.
        </li>
        <li>
          Callback URL: <code className="break-all">{redirectUrl}</code>
        </li>
        <li>
          Turn on <strong className="text-foreground">Webhooks</strong> with URL <code className="break-all">{webhookUrl}</code> and the <em>Issues</em> event. Linear then creates the webhook for every organization that connects.
        </li>
        <li>Copy the Client ID, Client Secret and the webhook signing secret into the form below.</li>
      </ol>
      <form action={save} noValidate className="grid gap-4 sm:grid-cols-3">
        <TextField name="clientId" label="Client ID" autoComplete="off" defaultValue={state.values?.clientId ?? ""} error={state.fieldErrors?.clientId} />
        <TextField name="clientSecret" label="Client Secret" type="password" autoComplete="off" error={state.fieldErrors?.clientSecret} />
        <TextField name="webhookSecret" label="Webhook signing secret" type="password" autoComplete="off" error={state.fieldErrors?.webhookSecret} />
        <div className="flex flex-wrap gap-2 sm:col-span-3">
          <FormError error={state.fieldErrors ? undefined : state.error} />
          <PendingButton size="sm" variant={configured ? "outline" : "default"} pendingLabel="Saving…">
            {configured ? "Replace credentials" : "Save Linear app"}
          </PendingButton>
          {configured ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive"
              onClick={async () => {
                if (!confirm("Remove the Linear app from TrueZehn? Connected workspaces stop receiving Linear work.")) return;
                await removeLinearAppAction();
                toast.success("Linear app removed");
                router.refresh();
              }}
            >
              <Trash2Icon data-icon="inline-start" />
              Remove from TrueZehn
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}

export function ConnectLinearButton({ slug, label = "Connect Linear" }: { slug: string; label?: string }) {
  const [state, action] = useActionState<R, FormData>(linearInstallAction, {});
  useEffect(() => {
    if (state.url) window.location.assign(state.url);
    else if (state.error) toast.error(state.error);
  }, [state]);
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <PendingButton pendingLabel="Opening Linear…">
        <ListChecksIcon data-icon="inline-start" />
        {label}
      </PendingButton>
    </form>
  );
}

export function LinearSyncButton({ slug }: { slug: string }) {
  const [state, action] = useActionState<R, FormData>(linearSyncAction, {});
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

export function LinearMapRow({ slug, id, name, count, memberId, people }: { slug: string; id: string; name: string; count: number; memberId: string | null; people: { memberId: string; name: string }[] }) {
  const [state, action] = useActionState<R, FormData>(linearMapAction, {});
  useNotify(state);
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <span className="w-40 truncate text-sm">{name}</span>
      <span className="w-20 text-xs text-muted-foreground">{count} items</span>
      <form action={action} className="flex flex-1 items-center gap-2">
        <WorkspaceField slug={slug} />
        <input type="hidden" name="linearUserId" value={id} />
        <NativeSelect size="sm" name="memberId" defaultValue={memberId ?? ""} aria-label={`TrueZehn member for ${name} in Linear`} className="min-w-48">
          <NativeSelectOption value="">Not mapped (shown as Linear)</NativeSelectOption>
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

export function LinearTeamSelect({ slug, teamId, teams }: { slug: string; teamId: string | null; teams: { id: string; name: string }[] }) {
  const [state, action] = useActionState<R, FormData>(linearTeamAction, {});
  useNotify(state);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <WorkspaceField slug={slug} />
      <label className="flex flex-col gap-1 text-sm font-medium">
        Team for Linear work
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

export function LinearDisconnectButton({ slug }: { slug: string }) {
  const [state, action] = useActionState<R, FormData>(linearDisconnectAction, {});
  useNotify(state);
  return (
    <form action={action} onSubmit={(e) => !confirm("Disconnect Linear? New work stops arriving; issues already imported stay.") && e.preventDefault()}>
      <WorkspaceField slug={slug} />
      <PendingButton variant="ghost" size="sm" className="text-destructive">
        <UnplugIcon data-icon="inline-start" />
        Disconnect
      </PendingButton>
    </form>
  );
}
