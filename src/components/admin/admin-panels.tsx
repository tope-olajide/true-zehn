"use client";

import { CheckCircle2Icon, CircleAlertIcon, CopyIcon, XCircleIcon } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { useActionState, useEffect, useId } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  saveAiLimitsAction,
  issueResetLinkAction,
  runHealthChecksAction,
  saveSignupLimitsAction,
  setLowPowerAction,
  type HealthState,
  type LimitsState,
  type ResetLinkState,
} from "@/server/admin/actions";

function Pending({ label, pending, variant }: { label: string; pending: string; variant?: "default" | "outline" }) {
  const { pending: p } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={p} className="self-start">
      {p ? <Spinner data-icon="inline-start" /> : null}
      {p ? pending : label}
    </Button>
  );
}

const probeLabels: Record<string, string> = {
  environment: "Runtime environment",
  database: "Netlify Database",
  blobs: "Netlify Blobs",
  "ai-gateway": "Netlify AI Gateway",
};

function summary(r: NonNullable<HealthState["results"]>[number]): string {
  if (!r.ok) return r.error ?? "Failed";
  const d = r.detail as Record<string, unknown> | undefined;
  if (r.name === "environment") return `Deploy context: ${String(d?.context)}`;
  if (r.name === "database") return `Read, write, search and transactions OK (${String(d?.driver)} driver)`;
  if (r.name === "blobs") return `Read, write and delete OK in ${String(d?.storeName)}`;
  if (r.name === "ai-gateway") return `${String(d?.model)} replied "${String(d?.text)}"`;
  return "OK";
}

export function HealthPanel() {
  const [state, action] = useActionState<HealthState, FormData>(runHealthChecksAction, {});
  const aiId = useId();
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-wrap items-center gap-4">
        <Pending label="Run checks" pending="Checking…" />
        <Field orientation="horizontal" className="w-auto">
          <Switch id={aiId} name="ai" />
          <FieldLabel htmlFor={aiId} className="font-normal">
            Include one AI Gateway call (uses a fraction of a credit)
          </FieldLabel>
        </Field>
      </form>
      {state.results ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Check</TableHead>
              <TableHead>Result</TableHead>
              <TableHead className="text-right">Time</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {state.results.map((r) => (
              <TableRow key={r.name}>
                <TableCell className="font-medium">{probeLabels[r.name] ?? r.name}</TableCell>
                <TableCell className="whitespace-normal">
                  <span className="flex items-start gap-2">
                    {r.ok ? (
                      <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" aria-label="Passed" />
                    ) : (
                      <XCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-label="Failed" />
                    )}
                    {summary(r)}
                  </span>
                </TableCell>
                <TableCell className="text-right font-mono text-xs">{r.ms} ms</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="text-sm text-muted-foreground">Checks wake the database briefly. Run them after deploys or when something looks wrong.</p>
      )}
    </div>
  );
}

export function SignupLimitsForm({ daily, total, used }: { daily: number; total: number; used: { today: number; total: number } }) {
  const [state, action] = useActionState<LimitsState, FormData>(saveSignupLimitsAction, {});
  useEffect(() => {
    if (state.saved) toast.success("Sign-up limits saved");
  }, [state]);
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <CircleAlertIcon />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <p className="text-sm text-muted-foreground">
        Public self-registrations so far: <strong className="text-foreground">{used.today}</strong> today (UTC),{" "}
        <strong className="text-foreground">{used.total}</strong> in total. Accounts you create (owner, judge) don&apos;t count.
      </p>
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <TextField name="dailySignups" label="Per day" type="number" min={0} max={100} defaultValue={String(daily)} error={state.fieldErrors?.dailySignups} />
        <TextField name="totalSignups" label="In total" type="number" min={0} max={1000} defaultValue={String(total)} error={state.fieldErrors?.totalSignups} />
      </FieldGroup>
      <Pending label="Save limits" pending="Saving…" variant="outline" />
    </form>
  );
}

export function LowPowerForm({ on }: { on: boolean }) {
  const id = useId();
  return (
    <form action={setLowPowerAction} className="flex flex-col gap-4">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor={id}>
            Low-power mode{" "}
            {on ? <Badge variant="attention">On</Badge> : <Badge variant="muted">Off</Badge>}
          </FieldLabel>
          <FieldDescription>
            Closes public sign-ups and pauses AI for everyone except the owner (briefs fall back to the rules-based summary).
            Scheduled deliveries join this switch in a later release. Stored in Netlify Blobs, so switching it never wakes the database or needs a redeploy.
          </FieldDescription>
        </FieldContent>
        <Switch id={id} name="lowPower" defaultChecked={on} />
      </Field>
      <Pending label="Apply" pending="Applying…" variant="outline" />
    </form>
  );
}

export function ResetLinkForm() {
  const [state, action] = useActionState<ResetLinkState, FormData>(issueResetLinkAction, {});
  const linkId = useId();
  return (
    <div className="flex flex-col gap-4">
      <form action={action} noValidate className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="flex-1">
          <TextField
            name="username"
            label="Username"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={state.values?.username}
            error={state.fieldErrors?.username ?? state.error}
          />
        </div>
        <div className="sm:pt-6">
          <Pending label="Create reset link" pending="Creating…" variant="outline" />
        </div>
      </form>
      {state.link ? (
        <Field>
          <FieldLabel htmlFor={linkId}>One-time link for {state.forUser}</FieldLabel>
          <InputGroup>
            <InputGroupInput id={linkId} readOnly value={state.link} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                aria-label="Copy reset link"
                onClick={async () => {
                  await navigator.clipboard.writeText(state.link!);
                  toast.success("Link copied");
                }}
              >
                <CopyIcon />
                Copy
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <FieldDescription>Shown once and valid for 24 hours. Send it privately. Earlier links for this person stop working.</FieldDescription>
        </Field>
      ) : null}
    </div>
  );
}

export function AiLimitsForm({ perDay, monthly }: { perDay: number; monthly: number }) {
  const [state, action] = useActionState<LimitsState, FormData>(saveAiLimitsAction, {});
  useEffect(() => {
    if (state.saved) toast.success("AI limits saved");
  }, [state]);
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <TextField name="aiActionsPerUserPerDay" label="AI actions per person per day" type="number" min={0} max={500} defaultValue={String(perDay)} error={state.fieldErrors?.aiActionsPerUserPerDay} />
        <TextField name="monthlyAiCredits" label="Monthly AI budget (credits)" type="number" min={0} max={300} step="0.5" defaultValue={String(monthly)} error={state.fieldErrors?.monthlyAiCredits} />
      </FieldGroup>
      <Pending label="Save AI limits" pending="Saving…" variant="outline" />
    </form>
  );
}
