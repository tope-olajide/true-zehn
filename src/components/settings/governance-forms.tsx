"use client";

import { useRouter } from "next/navigation";
import { useActionState, type ReactNode } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { deleteAccountAction, governanceAction, type GovState } from "@/server/governance/actions";

/** Runs a governance op and toasts from the result (rows may disappear on refresh). */
function useGov() {
  const router = useRouter();
  return async (fd: FormData) => {
    const r = await governanceAction({}, fd);
    if (r.ok && r.message) {
      toast.success(r.message);
      router.refresh();
    } else if (r.error) toast.error(r.error);
  };
}

export function RetentionForm({ slug, kinds, values, choices }: { slug: string; kinds: { key: string; label: string }[]; values: Record<string, number>; choices: readonly number[] }) {
  const run = useGov();
  const label = (d: number) => (d === 0 ? "Keep forever" : d < 365 ? `${d} days` : `${d / 365} year${d === 365 ? "" : "s"}`);
  return (
    <form action={run} className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value="retention" />
      <div className="grid gap-3 sm:grid-cols-2">
        {kinds.map((k) => (
          <label key={k.key} className="flex flex-col gap-1 text-sm font-medium">
            {k.label}
            <NativeSelect name={k.key} defaultValue={String(values[k.key] ?? 0)}>
              {choices.filter((c) => k.key !== "audit" || c === 0 || c >= 365).map((c) => (
                <NativeSelectOption key={c} value={String(c)}>
                  {label(c)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
        ))}
      </div>
      <PendingButton size="sm" className="self-start">
        Save retention
      </PendingButton>
    </form>
  );
}

export function GovOp({ slug, op, memberId, children, confirmText }: { slug: string; op: string; memberId: string; children: ReactNode; confirmText: string }) {
  const run = useGov();
  return (
    <form action={run} onSubmit={(e) => !confirm(confirmText) && e.preventDefault()}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="memberId" value={memberId} />
      <PendingButton size="sm" variant="ghost" className="h-7 px-2 text-xs">
        {children}
      </PendingButton>
    </form>
  );
}

export function DeleteWorkspaceForm({ slug }: { slug: string }) {
  const [state, action] = useActionState<GovState, FormData>(governanceAction, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value="delete-workspace" />
      <FormError error={state.fieldErrors ? undefined : state.error} />
      <TextField name="confirm" label={`Type ${slug} to confirm`} autoComplete="off" error={state.fieldErrors?.confirm} />
      <PendingButton variant="destructive" size="sm" className="self-start" pendingLabel="Deleting…">
        Delete this workspace and everything in it
      </PendingButton>
    </form>
  );
}

export function DeleteAccountForm() {
  const [state, action] = useActionState<GovState, FormData>(deleteAccountAction, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-3">
      <p className="text-sm">This deletes your account, your sign-ins and your memberships. Workspaces where you were the only person are deleted too. Records you shared in other workspaces stay with those teams. It can&apos;t be undone.</p>
      <FormError error={state.fieldErrors ? undefined : state.error} />
      <TextField name="password" label="Your password" type="password" autoComplete="current-password" error={state.fieldErrors?.password} />
      <PendingButton variant="destructive" size="sm" className="self-start" pendingLabel="Deleting…">
        Delete my account
      </PendingButton>
    </form>
  );
}
