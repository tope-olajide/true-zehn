"use client";

import { ExternalLinkIcon, RefreshCwIcon, Trash2Icon, UnplugIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { connectorAction, connectorAppAction, exportNotionAction, type ConnectorState } from "@/server/connectors/actions";

function useNotify(state: ConnectorState, refresh = true) {
  const router = useRouter();
  const last = useRef<ConnectorState | null>(null);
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

/** Owner: one OAuth app per vendor, with the URLs to paste into the vendor's console. */
export function ConnectorAppForm({ app, label, configured, steps, consoleUrl, urls, notionToken }: { app: string; label: string; configured: boolean; steps: string[]; consoleUrl: string; urls: { label: string; value: string }[]; notionToken?: string | null }) {
  const [state, action] = useActionState<ConnectorState, FormData>(connectorAppAction, {});
  useNotify(state);
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="flex items-center gap-2">
        {label}: {configured ? <Badge variant="success">Configured</Badge> : <Badge variant="muted">Not configured</Badge>}
        <a href={consoleUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline">
          Developer console <ExternalLinkIcon className="size-3" aria-hidden />
        </a>
      </p>
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-muted-foreground">
        {steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
        {urls.map((u) => (
          <div key={u.label} className="contents">
            <dt className="text-muted-foreground">{u.label}</dt>
            <dd>
              <code className="break-all">{u.value}</code>
            </dd>
          </div>
        ))}
      </dl>
      {notionToken !== undefined ? (
        <div className="rounded-md border p-2 text-xs">
          {notionToken ? (
            <>
              Notion sent this verification token. Paste it into the integration&apos;s Webhooks tab to turn on live updates: <code className="break-all">{notionToken}</code>
            </>
          ) : (
            "No verification token yet. After you add the webhook URL in Notion, it appears here."
          )}
        </div>
      ) : null}
      <form action={action} noValidate className="grid gap-3 sm:grid-cols-2">
        <input type="hidden" name="app" value={app} />
        <TextField name="clientId" label="Client ID" autoComplete="off" defaultValue={state.values?.clientId ?? ""} error={state.fieldErrors?.clientId} />
        <TextField name="clientSecret" label="Client Secret" type="password" autoComplete="off" error={state.fieldErrors?.clientSecret} />
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
          <FormError error={state.fieldErrors ? undefined : state.error} />
          <PendingButton size="sm" variant={configured ? "outline" : "default"} pendingLabel="Saving…">
            {configured ? "Replace credentials" : `Save ${label} app`}
          </PendingButton>
          {configured ? (
            <PendingButton size="sm" variant="ghost" className="text-destructive" name="op" value="remove" formNoValidate onClick={(e) => !confirm(`Remove the ${label} app? Connected workspaces stop syncing.`) && e.preventDefault()}>
              <Trash2Icon data-icon="inline-start" />
              Remove
            </PendingButton>
          ) : null}
          {notionToken ? (
            <PendingButton size="sm" variant="ghost" name="op" value="reset-notion-token" formNoValidate>
              Clear token
            </PendingButton>
          ) : null}
        </div>
      </form>
    </div>
  );
}

/** One connector operation as a small form (connect redirects to the vendor). */
export function ConnectorOp({ slug, provider, op, children, variant = "outline", confirmText, extra }: { slug: string; provider: string; op: "connect" | "sync" | "disconnect"; children: ReactNode; variant?: "default" | "outline" | "ghost"; confirmText?: string; extra?: Record<string, string> }) {
  const [state, action] = useActionState<ConnectorState, FormData>(connectorAction, {});
  useNotify(state);
  useEffect(() => {
    if (op === "connect" && state.url) window.location.assign(state.url);
  }, [state, op]);
  return (
    <form action={action} onSubmit={(e) => confirmText && !confirm(confirmText) && e.preventDefault()}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="provider" value={provider} />
      <input type="hidden" name="op" value={op} />
      {Object.entries(extra ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <PendingButton size="sm" variant={variant} className={op === "disconnect" ? "text-destructive" : undefined}>
        {op === "sync" ? <RefreshCwIcon data-icon="inline-start" /> : op === "disconnect" ? <UnplugIcon data-icon="inline-start" /> : null}
        {children}
      </PendingButton>
    </form>
  );
}

export function ConnectorMapRow({ slug, provider, label, id, name, count, memberId, people }: { slug: string; provider: string; label: string; id: string; name: string; count: number; memberId: string | null; people: { memberId: string; name: string }[] }) {
  const [state, action] = useActionState<ConnectorState, FormData>(connectorAction, {});
  useNotify(state);
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <span className="w-40 truncate text-sm">{name}</span>
      <span className="w-20 text-xs text-muted-foreground">{count} items</span>
      <form action={action} className="flex flex-1 items-center gap-2">
        <WorkspaceField slug={slug} />
        <input type="hidden" name="provider" value={provider} />
        <input type="hidden" name="op" value="map" />
        <input type="hidden" name="extUserId" value={id} />
        <NativeSelect size="sm" name="memberId" defaultValue={memberId ?? ""} aria-label={`TrueZehn member for ${name} in ${label}`} className="min-w-48">
          <NativeSelectOption value="">Not mapped (shown as {label})</NativeSelectOption>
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

export function ConnectorSelect({ slug, provider, op, name, label, value, options, empty }: { slug: string; provider: string; op: "team" | "notion-parent"; name: string; label: string; value: string | null; options: { id: string; name: string }[]; empty?: string }) {
  const [state, action] = useActionState<ConnectorState, FormData>(connectorAction, {});
  useNotify(state);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="provider" value={provider} />
      <input type="hidden" name="op" value={op} />
      <label className="flex flex-col gap-1 text-sm font-medium">
        {label}
        <NativeSelect name={name} defaultValue={value ?? ""}>
          {empty !== undefined ? <NativeSelectOption value="">{empty}</NativeSelectOption> : null}
          {options.map((o) => (
            <NativeSelectOption key={o.id} value={o.id}>
              {o.name}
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

/** Recap page: export to the workspace's Notion (owner only). */
export function NotionExportButton({ slug, recapId }: { slug: string; recapId: string }) {
  const [state, action] = useActionState<ConnectorState, FormData>(exportNotionAction, {});
  useEffect(() => {
    if (state.error) toast.error(state.error);
    else if (state.ok && state.url) toast.success("Exported to Notion", { action: { label: "Open", onClick: () => window.open(state.url, "_blank", "noopener,noreferrer") } });
  }, [state]);
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="recapId" value={recapId} />
      <PendingButton size="sm" variant="outline" pendingLabel="Exporting…">
        Notion
      </PendingButton>
      {state.ok && state.url ? (
        <Button asChild size="sm" variant="link">
          <a href={state.url} target="_blank" rel="noreferrer noopener">
            Open in Notion
          </a>
        </Button>
      ) : null}
    </form>
  );
}

/** Token connectors: paste a token (Trello first opens an authorize link that shows it). */
export function ConnectorTokenForm({ slug, provider, label, help, authorizeHref }: { slug: string; provider: string; label: string; help: string; authorizeHref: string | null }) {
  const [state, action] = useActionState<ConnectorState, FormData>(connectorAction, {});
  useNotify(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="provider" value={provider} />
      <input type="hidden" name="op" value="token" />
      <p className="text-muted-foreground">{help}</p>
      {authorizeHref ? (
        <a href={authorizeHref} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 self-start text-sm underline underline-offset-4">
          Get a token <ExternalLinkIcon className="size-3" aria-hidden />
        </a>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-64 flex-1">
          <TextField name="token" label={label} type="password" autoComplete="off" error={state.fieldErrors?.token} />
        </div>
        <PendingButton size="sm" pendingLabel="Checking…">
          Connect
        </PendingButton>
      </div>
      <FormError error={state.fieldErrors ? undefined : state.error} />
    </form>
  );
}
