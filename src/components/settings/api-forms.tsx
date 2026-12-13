"use client";

import { CopyIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { apiAction, type ApiState } from "@/server/api/actions";

function useApi() {
  const [state, action] = useActionState<ApiState, FormData>(apiAction, {});
  const router = useRouter();
  const last = useRef<ApiState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok && state.message) {
      toast.success(state.message);
      router.refresh();
    } else if (state.error && !state.fieldErrors) toast.error(state.error);
  }, [state, router]);
  return { state, action };
}

function Secret({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-primary/40 bg-primary/5 p-3">
      <label htmlFor={`secret-${label}`} className="text-sm font-medium">
        {label} (shown once)
      </label>
      <div className="flex gap-2">
        <Input id={`secret-${label}`} readOnly value={value} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button type="button" size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Copied"))}>
          <CopyIcon data-icon="inline-start" />
          Copy
        </Button>
      </div>
    </div>
  );
}

function Checks({ name, options, legend }: { name: string; options: { value: string; label: string; disabled?: boolean }[]; legend: string }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="flex items-center gap-2 text-sm aria-disabled:opacity-50" aria-disabled={o.disabled || undefined}>
          <input type="checkbox" name={name} value={o.value} disabled={o.disabled} className="size-4" />
          <code className="text-xs">{o.value}</code> {o.label}
        </label>
      ))}
    </fieldset>
  );
}

export function ApiKeyForm({ slug, scopes }: { slug: string; scopes: { value: string; label: string; disabled?: boolean }[] }) {
  const { state, action } = useApi();
  return (
    <form action={action} noValidate className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value="key.create" />
      <FormError error={state.fieldErrors ? undefined : state.error} />
      {state.secret?.startsWith("tzak_") ? <Secret value={state.secret} label="API key" /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="name" label="Name" placeholder="Release script" maxLength={60} error={state.fieldErrors?.name} />
        <label className="flex flex-col gap-1 text-sm font-medium">
          Expires after
          <NativeSelect name="days" defaultValue="90">
            <NativeSelectOption value="30">30 days</NativeSelectOption>
            <NativeSelectOption value="90">90 days</NativeSelectOption>
            <NativeSelectOption value="365">1 year</NativeSelectOption>
          </NativeSelect>
        </label>
      </div>
      <Checks name="scopes" legend="Permissions" options={scopes} />
      {state.fieldErrors?.scopes ? <p className="text-sm text-destructive">{state.fieldErrors.scopes}</p> : null}
      <PendingButton size="sm" className="self-start">
        Create API key
      </PendingButton>
    </form>
  );
}

export function WebhookForm({ slug, events }: { slug: string; events: string[] }) {
  const { state, action } = useApi();
  return (
    <form action={action} noValidate className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value="hook.create" />
      <FormError error={state.fieldErrors ? undefined : state.error} />
      {state.secret?.startsWith("whsec_") ? <Secret value={state.secret} label="Signing secret" /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="url" label="Endpoint URL (https)" placeholder="https://example.com/hooks/truezehn" error={state.fieldErrors?.url} />
        <TextField name="description" label="Description (optional)" maxLength={100} />
      </div>
      <Checks name="events" legend="Events" options={events.map((e) => ({ value: e, label: "" }))} />
      {state.fieldErrors?.events ? <p className="text-sm text-destructive">{state.fieldErrors.events}</p> : null}
      <PendingButton size="sm" className="self-start">
        Add webhook
      </PendingButton>
    </form>
  );
}

/**
 * A small one-button operation (revoke, ping, enable, delete…). The toast comes from the action's
 * result, not component state: the refreshed list may remove this row before state could arrive.
 */
export function ApiOp({ slug, op, id, children, variant = "ghost", confirmText }: { slug: string; op: string; id: string; children: ReactNode; variant?: "ghost" | "outline"; confirmText?: string }) {
  const router = useRouter();
  const [secret, setSecret] = useState<string | null>(null);
  const run = async (fd: FormData) => {
    const r = await apiAction({}, fd);
    if (r.ok) {
      if (r.message) toast.success(r.message);
      if (r.secret) setSecret(r.secret);
      router.refresh();
    } else if (r.error) toast.error(r.error);
  };
  return (
    <form action={run} onSubmit={(e) => confirmText && !confirm(confirmText) && e.preventDefault()}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="id" value={id} />
      <PendingButton size="sm" variant={variant} className={op.endsWith("delete") || op.endsWith("revoke") ? "text-destructive" : undefined}>
        {children}
      </PendingButton>
      {secret ? <Secret value={secret} label="New signing secret" /> : null}
    </form>
  );
}
const MAP_FIELDS = [
  { name: "externalId", label: "Unique id field", placeholder: "id", required: true },
  { name: "title", label: "Title field", placeholder: "summary", required: true },
  { name: "kind", label: "Kind field (optional)", placeholder: "type" },
  { name: "url", label: "Link field (optional)", placeholder: "links.html" },
  { name: "occurredAt", label: "Time field (optional)", placeholder: "created_at" },
  { name: "userEmail", label: "Person's email field (optional)", placeholder: "author.email" },
  { name: "body", label: "Details field (optional)", placeholder: "description" },
];

export function SourceForm({ slug, teams }: { slug: string; teams: { id: string; name: string }[] }) {
  const { state, action } = useApi();
  // Echoed back by the action: React resets the form after each submit, so "Try mapping" keeps what was typed.
  const v = state.values ?? {};
  return (
    <form action={action} noValidate className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <FormError error={state.fieldErrors ? undefined : state.error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="name" label="Source name" placeholder="Deploy bot" maxLength={60} defaultValue={v.name} error={state.fieldErrors?.name} />
        <label className="flex flex-col gap-1 text-sm font-medium">
          Team (optional)
          <NativeSelect name="teamId" defaultValue={v.teamId ?? ""}>
            <NativeSelectOption value="">Everyone in the workspace</NativeSelectOption>
            {teams.map((t) => (
              <NativeSelectOption key={t.id} value={t.id}>
                {t.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        {MAP_FIELDS.map((f) => (
          <TextField key={f.name} name={f.name} label={f.label} placeholder={f.placeholder} defaultValue={v[f.name]} error={f.name === "externalId" ? state.fieldErrors?.mapping : undefined} />
        ))}
        <label className="flex flex-col gap-1 text-sm font-medium">
          Default kind
          <NativeSelect name="defaultKind" defaultValue={v.defaultKind || "progress"}>
            {["shipped", "progress", "decision", "blocker", "plan", "action"].map((k) => (
              <NativeSelectOption key={k} value={k}>
                {k}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      </div>
      <label htmlFor="src-kindmap" className="text-sm font-medium">
        Kind values (optional, one per line: <code>deploy=shipped</code>)
      </label>
      <Textarea id="src-kindmap" name="kindMap" rows={2} defaultValue={v.kindMap} placeholder={"deploy=shipped\nincident=blocker"} />
      <label htmlFor="src-sample" className="text-sm font-medium">
        Sample event (to try the mapping)
      </label>
      <Textarea id="src-sample" name="sample" rows={4} defaultValue={v.sample} className="font-mono text-xs" placeholder='{"id": "d-42", "summary": "Deployed web 1.8", "type": "deploy", "author": {"email": "ada@example.com"}}' />
      {state.preview ? (
        <pre className="overflow-x-auto rounded-md border bg-muted/40 p-2 text-xs" aria-label="Mapped result">
          {state.preview}
        </pre>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <PendingButton size="sm" variant="outline" name="op" value="source.preview">
          Try mapping
        </PendingButton>
        <PendingButton size="sm" name="op" value="source.create">
          Create source
        </PendingButton>
      </div>
    </form>
  );
}
