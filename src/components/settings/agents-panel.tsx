"use client";

import { BotIcon, CheckIcon, CopyIcon, KeyRoundIcon, PowerIcon, Trash2Icon } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { agentOpAction, createAgentAction, createTokenAction } from "@/server/agents/actions";
import type { ActionResult } from "@/server/errors";

export function CreateAgentForm({ slug }: { slug: string }) {
  const [state, action] = useActionState<ActionResult, FormData>(createAgentAction, {});
  const form = useRef<HTMLFormElement>(null);
  const roleId = useId();
  useEffect(() => {
    if (state.ok) {
      toast.success("Agent created. Issue it a token below.");
      form.current?.reset();
    }
  }, [state]);
  return (
    <form ref={form} action={action} noValidate className="grid gap-3 sm:grid-cols-[1fr_1fr_10rem_auto] sm:items-end">
      <WorkspaceField slug={slug} />
      <TextField name="name" label="Agent name" placeholder="e.g. Release Bot" maxLength={40} defaultValue={state.values?.name} error={state.fieldErrors?.name} />
      <TextField name="description" label="What it does (optional)" maxLength={200} defaultValue={state.values?.description} error={state.fieldErrors?.description} />
      <Field>
        <FieldLabel htmlFor={roleId}>Role</FieldLabel>
        <NativeSelect id={roleId} name="role" defaultValue="member">
          <NativeSelectOption value="member">Member</NativeSelectOption>
          <NativeSelectOption value="read_only">Read-only</NativeSelectOption>
        </NativeSelect>
      </Field>
      <PendingButton pendingLabel="Creating…">
        <BotIcon data-icon="inline-start" />
        Create agent
      </PendingButton>
      <div className="sm:col-span-4">
        <FormError error={state.error} />
      </div>
    </form>
  );
}

function TokenForm({ slug, agentId }: { slug: string; agentId: string }) {
  const [state, action] = useActionState<ActionResult & { token?: string }, FormData>(createTokenAction, {});
  const [copied, setCopied] = useState(false);
  const daysId = useId();
  return (
    <div className="flex flex-col gap-3">
      <form action={action} noValidate className="grid gap-3 sm:grid-cols-[1fr_auto_8rem_auto] sm:items-end">
        <WorkspaceField slug={slug} />
        <input type="hidden" name="agentId" value={agentId} />
        <TextField name="name" label="Token name" placeholder="e.g. CI" maxLength={40} error={state.fieldErrors?.name} />
        <FieldSet>
          <FieldLegend variant="label">Scopes</FieldLegend>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox name="scopes" value="checkins:write" defaultChecked /> Check-ins
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox name="scopes" value="activities:write" defaultChecked /> Activity
            </label>
          </div>
          {state.fieldErrors?.scopes ? <FieldError>{state.fieldErrors.scopes}</FieldError> : null}
        </FieldSet>
        <Field>
          <FieldLabel htmlFor={daysId}>Expires</FieldLabel>
          <NativeSelect id={daysId} name="days" defaultValue="30">
            <NativeSelectOption value="7">7 days</NativeSelectOption>
            <NativeSelectOption value="30">30 days</NativeSelectOption>
            <NativeSelectOption value="90">90 days</NativeSelectOption>
          </NativeSelect>
        </Field>
        <PendingButton variant="outline" pendingLabel="Issuing…">
          <KeyRoundIcon data-icon="inline-start" />
          Issue token
        </PendingButton>
        <FieldSet className="sm:col-span-4">
          <FieldLegend variant="label">Or an API and MCP key, acting as this agent (its own role and teams)</FieldLegend>
          <div className="flex flex-wrap gap-4">
            {[
              ["activities:read", "Read activity"],
              ["goals:read", "Read goals"],
              ["memory:read", "Search Memory and drift check"],
              ["activities:write", "Log work"],
              ["goals:write", "Goal updates"],
            ].map(([v, l], i) => (
              <label key={v} className="flex items-center gap-2 text-sm">
                <Checkbox name="apiScopes" value={v} defaultChecked={i < 3} /> {l}
              </label>
            ))}
          </div>
        </FieldSet>
        <PendingButton variant="outline" name="type" value="api" pendingLabel="Issuing…" className="sm:col-span-4 sm:justify-self-start">
          <KeyRoundIcon data-icon="inline-start" />
          Issue MCP key
        </PendingButton>
      </form>
      <FormError error={state.error} />
      {state.token ? (
        <Field>
          <FieldLabel htmlFor={`${daysId}-tok`}>New token (shown once)</FieldLabel>
          <InputGroup>
            <InputGroupInput id={`${daysId}-tok`} readOnly value={state.token} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                aria-label="Copy token"
                onClick={async () => {
                  await navigator.clipboard.writeText(state.token!);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? "Copied" : "Copy"}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <FieldDescription>Store it as a secret where the agent runs. TrueZehn keeps only a hash, so it can&apos;t show it again.</FieldDescription>
        </Field>
      ) : null}
    </div>
  );
}

function Op({ slug, fields, label, icon, destructive, confirmText }: { slug: string; fields: Record<string, string>; label: string; icon: React.ReactNode; destructive?: boolean; confirmText?: string }) {
  const [state, action] = useActionState<ActionResult, FormData>(agentOpAction, {});
  useEffect(() => {
    if (state.error) toast.error(state.error);
  }, [state]);
  return (
    <form action={action} onSubmit={(e) => confirmText && !confirm(confirmText) && e.preventDefault()}>
      <WorkspaceField slug={slug} />
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <PendingButton variant="ghost" size="sm" className={destructive ? "text-destructive" : undefined}>
        {icon}
        {label}
      </PendingButton>
    </form>
  );
}

export type AgentView = {
  memberId: string;
  name: string;
  description: string | null;
  role: string;
  status: string;
  creatorName: string | null;
  canManage: boolean;
  tokens: { id: string; name: string; prefix: string; scopes: string[]; expires: string; lastUsed: string | null; state: "active" | "revoked" | "expired" }[];
};

export function AgentCard({ slug, agent }: { slug: string; agent: AgentView }) {
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="agent">
          <BotIcon data-icon="inline-start" aria-hidden />
          Agent
        </Badge>
        <span className="font-medium">{agent.name}</span>
        <Badge variant="outline">{agent.role === "read_only" ? "Read-only" : "Member"}</Badge>
        {agent.status !== "active" ? <Badge variant="muted">Off</Badge> : null}
        <span className="text-xs text-muted-foreground">Created by {agent.creatorName ?? "a former member"}</span>
      </div>
      {agent.description ? <p className="text-sm text-muted-foreground">{agent.description}</p> : null}
      {agent.tokens.length ? (
        <ul className="flex flex-col gap-1 text-sm" aria-label={`Tokens for ${agent.name}`}>
          {agent.tokens.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2">
              <code className="text-xs">tzat_{t.prefix}…</code>
              <span>{t.name}</span>
              <span className="text-xs text-muted-foreground">
                {t.scopes.join(", ")} · {t.state === "active" ? `expires ${t.expires}` : t.state} {t.lastUsed ? `· last used ${t.lastUsed}` : "· never used"}
              </span>
              {agent.canManage && t.state === "active" ? <Op slug={slug} fields={{ op: "revoke", tokenId: t.id }} label="Revoke" icon={null} destructive /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {agent.canManage ? (
        <>
          {agent.status === "active" ? <TokenForm slug={slug} agentId={agent.memberId} /> : null}
          <div className="flex flex-wrap gap-1">
            <Op slug={slug} fields={{ op: agent.status === "active" ? "disable" : "enable", agentId: agent.memberId }} label={agent.status === "active" ? "Turn off" : "Turn on"} icon={<PowerIcon data-icon="inline-start" />} />
            <Op slug={slug} fields={{ op: "delete", agentId: agent.memberId }} label="Delete agent" icon={<Trash2Icon data-icon="inline-start" />} destructive confirmText={`Delete ${agent.name}? Its tokens stop working at once. Its past work stays.`} />
          </div>
        </>
      ) : null}
    </li>
  );
}
