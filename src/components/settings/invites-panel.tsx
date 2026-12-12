"use client";

import { CheckIcon, CopyIcon, LinkIcon, MailIcon } from "lucide-react";
import { startTransition, useActionState, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { RoleBadge } from "@/components/shared/role-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/time";
import { roleLabels, type InviteStatus } from "@/server/authz/policy";
import type { WorkspaceRole } from "@/server/db/schema/workspace";
import type { ActionResult } from "@/server/errors";
import { createInviteAction, revokeInviteAction, type InviteCreated } from "@/server/invites/actions";
import { EmailInviteForm } from "@/components/channels/channel-forms";

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>Invite link</FieldLabel>
      <InputGroup>
        <InputGroupInput id={id} readOnly value={link} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            aria-label="Copy invite link"
            onClick={async () => {
              await navigator.clipboard.writeText(link);
              setCopied(true);
              toast.success("Link copied");
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? "Copied" : "Copy"}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <FieldDescription>Shown once. Send it in chat or in person. Anyone with the link can join until it expires or runs out of uses.</FieldDescription>
    </Field>
  );
}

export function CreateInviteForm({
  slug,
  roles,
  teams,
  emailOn = false,
  workspaceName = "",
}: {
  slug: string;
  roles: WorkspaceRole[];
  teams: { id: string; label: string }[];
  emailOn?: boolean;
  workspaceName?: string;
}) {
  const [state, action] = useActionState<InviteCreated, FormData>(createInviteAction, {});
  const roleId = useId();
  const teamId = useId();
  const expId = useId();
  const usesId = useId();
  const v = state.values;
  return (
    <div className="flex flex-col gap-6">
      <form action={action} noValidate className="flex flex-col gap-6">
        <WorkspaceField slug={slug} />
        <FormError error={state.error} />
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={roleId}>Role</FieldLabel>
            <NativeSelect id={roleId} name="role" defaultValue={v?.role ?? (roles.includes("member") ? "member" : roles[0])}>
              {roles.map((r) => (
                <NativeSelectOption key={r} value={r}>
                  {roleLabels[r]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {state.fieldErrors?.role ? <FieldDescription className="text-destructive">{state.fieldErrors.role}</FieldDescription> : null}
          </Field>
          <Field>
            <FieldLabel htmlFor={teamId}>Add to team</FieldLabel>
            <NativeSelect id={teamId} name="teamId" defaultValue={v?.teamId ?? ""}>
              <NativeSelectOption value="">No team</NativeSelectOption>
              {teams.map((t) => (
                <NativeSelectOption key={t.id} value={t.id}>
                  {t.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {state.fieldErrors?.teamId ? <FieldDescription className="text-destructive">{state.fieldErrors.teamId}</FieldDescription> : null}
          </Field>
          <Field>
            <FieldLabel htmlFor={expId}>Expires after</FieldLabel>
            <NativeSelect id={expId} name="expiresInDays" defaultValue={v?.expiresInDays ?? "7"}>
              <NativeSelectOption value="1">1 day</NativeSelectOption>
              <NativeSelectOption value="7">7 days</NativeSelectOption>
              <NativeSelectOption value="30">30 days</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor={usesId}>Can be used by</FieldLabel>
            <NativeSelect id={usesId} name="maxUses" defaultValue={v?.maxUses ?? "1"}>
              <NativeSelectOption value="1">1 person</NativeSelectOption>
              <NativeSelectOption value="5">Up to 5 people</NativeSelectOption>
              <NativeSelectOption value="25">Up to 25 people</NativeSelectOption>
            </NativeSelect>
          </Field>
        </FieldGroup>
        <TextField name="note" label="Note for yourself (optional)" placeholder="e.g. For Ada, design contractor" maxLength={120} defaultValue={v?.note} error={state.fieldErrors?.note} />
        <PendingButton className="self-start" pendingLabel="Creating link…">
          <LinkIcon data-icon="inline-start" />
          Create invite link
        </PendingButton>
      </form>
      {state.link ? <CopyLink key={state.link} link={state.link} /> : null}
      {state.link && emailOn ? <EmailInviteForm key={`e-${state.link}`} slug={slug} link={state.link} workspaceName={workspaceName} /> : null}
      {!emailOn ? (
        <Alert>
          <MailIcon />
          <AlertTitle>Email invites: Not configured</AlertTitle>
          <AlertDescription>Links work without email. Once the instance owner turns on email in Admin, you can email a new link straight from here.</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

export type InviteListRow = {
  id: string;
  role: WorkspaceRole;
  teamName: string | null;
  note: string | null;
  uses: number;
  maxUses: number;
  expiresAt: Date;
  createdByName: string | null;
  canRevoke: boolean;
  status: InviteStatus;
};

const statusBadge: Record<InviteStatus, { label: string; variant: "success" | "muted" | "attention" | "outline" }> = {
  active: { label: "Active", variant: "success" },
  used: { label: "Used up", variant: "muted" },
  expired: { label: "Expired", variant: "attention" },
  revoked: { label: "Turned off", variant: "outline" },
};

export function InvitesTable({ slug, rows, dates }: { slug: string; rows: InviteListRow[]; dates: { format: string; timeZone: string } }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(revokeInviteAction, {});
  useEffect(() => {
    if (state.ok) toast.success("Invite link turned off");
    if (state.error) toast.error(state.error);
  }, [state]);
  if (!rows.length) return <p className="text-sm text-muted-foreground">No invite links yet.</p>;
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Role</TableHead>
            <TableHead>Team</TableHead>
            <TableHead>Uses</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Created by</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>
                <div className="flex flex-col gap-1">
                  <RoleBadge role={r.role} />
                  {r.note ? <span className="text-xs text-muted-foreground">{r.note}</span> : null}
                </div>
              </TableCell>
              <TableCell>{r.teamName ?? <span className="text-muted-foreground">None</span>}</TableCell>
              <TableCell className="tabular-nums">
                {r.uses} / {r.maxUses}
              </TableCell>
              <TableCell>
                <time dateTime={new Date(r.expiresAt).toISOString()} className="whitespace-nowrap">
                  {formatDate(r.expiresAt, dates.format, dates.timeZone, { withTime: true })}
                </time>
              </TableCell>
              <TableCell>
                <Badge variant={statusBadge[r.status].variant}>{statusBadge[r.status].label}</Badge>
              </TableCell>
              <TableCell>{r.createdByName ?? "Former member"}</TableCell>
              <TableCell className="text-right">
                {r.status === "active" && r.canRevoke ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() => {
                      const fd = new FormData();
                      fd.set("workspace", slug);
                      fd.set("inviteId", r.id);
                      startTransition(() => action(fd));
                    }}
                  >
                    Turn off
                  </Button>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
