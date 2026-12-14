"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton } from "@/components/shared/form-bits";
import { confirmTwoFactorAction, disableTwoFactorAction, enableTwoFactorAction, verifySignInCodeAction, type TwoFactorState } from "@/server/auth/two-factor";

export function SignInCodeForm({ next }: { next: string }) {
  const [state, action] = useActionState<TwoFactorState, FormData>(verifySignInCodeAction, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <FormError error={state.error} />
      <TextField name="code" label="Code" autoComplete="one-time-code" inputMode="text" autoFocus placeholder="123456 or a backup code" />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="trust" className="size-4" /> Trust this device for 30 days
      </label>
      <PendingButton pendingLabel="Checking…">Verify</PendingButton>
    </form>
  );
}

/** Account page: set up (password → secret → first code) or turn off. */
export function TwoFactorPanel({ enabled }: { enabled: boolean }) {
  const [setup, start] = useActionState<TwoFactorState, FormData>(enableTwoFactorAction, {});
  const [confirmed, confirm] = useActionState<TwoFactorState, FormData>(confirmTwoFactorAction, {});
  const [off, disable] = useActionState<TwoFactorState, FormData>(disableTwoFactorAction, {});
  const router = useRouter();
  const last = useRef<TwoFactorState[]>([]);
  useEffect(() => {
    for (const s of [confirmed, off]) {
      if (last.current.includes(s)) continue;
      if (s.ok && s.message) {
        toast.success(s.message);
        router.refresh();
      }
    }
    last.current = [confirmed, off];
  }, [confirmed, off, router]);

  if (enabled && confirmed.step !== "done") {
    return (
      <form action={disable} noValidate className="flex flex-col gap-3">
        <p className="text-sm">Two-factor is on. Signing in asks for a code from your authenticator app.</p>
        <FormError error={off.error} />
        <TextField name="password" label="Password (to turn it off)" type="password" autoComplete="current-password" />
        <PendingButton variant="outline" size="sm" className="self-start text-destructive">
          Turn off two-factor
        </PendingButton>
      </form>
    );
  }
  if (confirmed.step === "done") return <p className="text-sm">{confirmed.message}</p>;
  if (setup.step === "verify") {
    const codes = confirmed.backupCodes ?? setup.backupCodes ?? [];
    return (
      <div className="flex flex-col gap-3 text-sm">
        <p>
          Add TrueZehn to your authenticator app (1Password, Google Authenticator, Authy…). On a phone, <a href={setup.totpURI} className="underline underline-offset-4">open this link</a>; otherwise enter this key by hand:
        </p>
        <code className="rounded-md border bg-muted/40 p-2 break-all" aria-label="Setup key">
          {setup.secret}
        </code>
        <p>Backup codes (each works once, if you lose your phone). Save them now:</p>
        <ul className="grid grid-cols-2 gap-1 font-mono text-xs sm:grid-cols-5" aria-label="Backup codes">
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <form action={confirm} noValidate className="flex flex-col gap-3">
          <FormError error={confirmed.error} />
          <TextField name="code" label="6-digit code from the app" autoComplete="one-time-code" inputMode="numeric" />
          <PendingButton size="sm" className="self-start">
            Turn on two-factor
          </PendingButton>
        </form>
      </div>
    );
  }
  return (
    <form action={start} noValidate className="flex flex-col gap-3">
      <p className="text-sm">Ask for a code from an authenticator app when you sign in, so a stolen password isn&apos;t enough.</p>
      <FormError error={setup.error} />
      <TextField name="password" label="Your password" type="password" autoComplete="current-password" />
      <PendingButton size="sm" className="self-start">
        Set up two-factor
      </PendingButton>
    </form>
  );
}
