"use client";

import { ExternalLinkIcon, MailIcon, MessageSquareIcon, SendIcon, Trash2Icon, UnplugIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import {
  channelEventsAction,
  connectTeamsChannelAction,
  disconnectChannelAction,
  emailInviteAction,
  linkSlackAction,
  linkTeamsAction,
  removeEmailAction,
  removeSlackAppAction,
  retryProblemAction,
  saveEmailAction,
  saveSlackAppAction,
  sendEmailCodeAction,
  slackInstallAction,
  slackManifestUrlAction,
  testChannelAction,
  testEmailAction,
  testMineAction,
  unlinkAction,
  verifyEmailCodeAction,
  type R,
} from "@/server/channels/actions";

/** Toasts each new result once; refreshes the page after a success when asked. */
function useResult(state: R, { refresh = false }: { refresh?: boolean } = {}) {
  const router = useRouter();
  const last = useRef<R | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok && state.message) toast.success(state.message);
    else if (state.error && !state.fieldErrors) toast.error(state.error);
    if (state.ok && refresh) router.refresh();
  }, [state, refresh, router]);
}

function SmallAction({ action, children, fields, variant = "outline", confirmText, pendingLabel }: { action: (p: R, fd: FormData) => Promise<R>; children: React.ReactNode; fields: Record<string, string>; variant?: "outline" | "ghost"; confirmText?: string; pendingLabel?: string }) {
  const [state, run] = useActionState<R, FormData>(action, {});
  useResult(state, { refresh: true });
  return (
    <form action={run} onSubmit={(e) => confirmText && !confirm(confirmText) && e.preventDefault()}>
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <PendingButton variant={variant} size="sm" pendingLabel={pendingLabel} className={variant === "ghost" ? "text-destructive" : undefined}>
        {children}
      </PendingButton>
    </form>
  );
}

// Admin ---------------------------------------------------------------------------------------

export function EmailAdmin({ from, since }: { from: string | null; since: string | null }) {
  const [state, save] = useActionState<R, FormData>(saveEmailAction, {});
  const [test, sendTest] = useActionState<R, FormData>(testEmailAction, {});
  useResult(state, { refresh: true });
  useResult(test);
  const router = useRouter();
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        Email (Resend): {from ? <Badge variant="success">Configured</Badge> : <Badge variant="muted">Not configured</Badge>}
        {from ? <span className="text-muted-foreground">Sending as {from}{since ? ` since ${since}` : ""}</span> : null}
      </p>
      {!from ? (
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-muted-foreground">
          <li>Create a free account at resend.com (3,000 emails a month, 100 a day).</li>
          <li>Under Domains, add a sending subdomain you own, for example <code>mail.example.com</code>, and add the DNS records Resend shows at your DNS host. Wait until it says Verified.</li>
          <li>Under API Keys, create a key with <strong className="text-foreground">Sending access</strong> for that domain.</li>
          <li>Paste the key below and choose the sender, for example <code>TrueZehn &lt;notifications@mail.example.com&gt;</code>. The key is stored encrypted.</li>
        </ol>
      ) : null}
      <form action={save} noValidate className="grid gap-4 sm:grid-cols-2">
        <TextField name="apiKey" label={from ? "New API key" : "Resend API key"} type="password" autoComplete="off" error={state.fieldErrors?.apiKey} />
        <TextField name="from" label="Sender" placeholder="TrueZehn <notifications@mail.example.com>" defaultValue={state.values?.from ?? from ?? ""} error={state.fieldErrors?.from} />
        <div className="sm:col-span-2">
          <PendingButton size="sm" pendingLabel="Saving…">
            {from ? "Update email settings" : "Save email settings"}
          </PendingButton>
        </div>
      </form>
      {from ? (
        <div className="flex flex-wrap items-end gap-2 border-t pt-4">
          <form action={sendTest} noValidate className="flex flex-wrap items-end gap-2">
            <TextField name="to" label="Send a test to" type="email" autoComplete="email" />
            <PendingButton variant="outline" size="sm" pendingLabel="Sending…">
              <SendIcon data-icon="inline-start" />
              Send test email
            </PendingButton>
          </form>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={async () => {
              if (!confirm("Turn off email for this instance? Email notifications, invite emails and email resets stop.")) return;
              await removeEmailAction();
              toast.success("Email turned off");
              router.refresh();
            }}
          >
            <Trash2Icon data-icon="inline-start" />
            Turn off email
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function SlackAdmin({ configured, htmlUrl, redirectUrl }: { configured: boolean; htmlUrl: string | null; redirectUrl: string }) {
  const [state, save] = useActionState<R, FormData>(saveSlackAppAction, {});
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  useResult(state, { refresh: true });
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="flex items-center gap-2">
        Slack app: {configured ? <Badge variant="success">Configured</Badge> : <Badge variant="muted">Not configured</Badge>}
      </p>
      {configured ? (
        <p className="text-muted-foreground">
          For <code>/truezehn</code> in Slack, the app needs the <code>commands</code> scope, a slash command <code>/truezehn</code> pointing to <code className="break-all">{redirectUrl.replace(/\/callback$/, "/commands")}</code>, Interactivity pointing to <code className="break-all">{redirectUrl.replace(/\/callback$/, "/interactive")}</code>, and the Signing Secret saved below. Apps created from the manifest after Dec 13 have all of these; then reinstall it from Integrations.
        </p>
      ) : null}
      {!configured ? (
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-muted-foreground">
          <li>
            Click <strong className="text-foreground">Create the Slack app</strong>. Slack opens with the app filled in from a manifest: a bot that posts messages and DMs, reads member names, and lets each workspace pick a channel. Choose your Slack workspace and click Create.
          </li>
          <li>
            In the app&apos;s <strong className="text-foreground">Basic Information</strong>, under App Credentials, copy the Client ID, Client Secret and Signing Secret into the form below. Optionally copy the App ID too. The manifest also adds the <code>/truezehn</code> command and interactive modals.
          </li>
          <li>
            To let other Slack workspaces install it, open <strong className="text-foreground">Manage Distribution</strong> and turn on public distribution. Your own Slack workspace works without this.
          </li>
          <li>
            The redirect URL is already set to <code className="break-all">{redirectUrl}</code>. Create the app from the address people will use (production).
          </li>
        </ol>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {!configured ? (
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              window.open(await slackManifestUrlAction(), "_blank", "noopener,noreferrer");
              setBusy(false);
            }}
          >
            {busy ? <Spinner data-icon="inline-start" /> : <MessageSquareIcon data-icon="inline-start" />}
            Create the Slack app
          </Button>
        ) : (
          <>
            {htmlUrl ? (
              <Button asChild variant="outline" size="sm">
                <a href={htmlUrl} target="_blank" rel="noreferrer noopener">
                  Open on Slack
                  <ExternalLinkIcon data-icon="inline-end" />
                </a>
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              onClick={async () => {
                if (!confirm("Remove the Slack app from TrueZehn? Workspaces can't add it again until it's set up.")) return;
                await removeSlackAppAction();
                toast.success("Slack app removed");
                router.refresh();
              }}
            >
              <Trash2Icon data-icon="inline-start" />
              Remove from TrueZehn
            </Button>
          </>
        )}
      </div>
      <form action={save} noValidate className="grid gap-4 sm:grid-cols-2">
        <TextField name="clientId" label="Client ID" autoComplete="off" defaultValue={state.values?.clientId ?? ""} error={state.fieldErrors?.clientId} />
        <TextField name="clientSecret" label="Client Secret" type="password" autoComplete="off" error={state.fieldErrors?.clientSecret} />
        <TextField name="signingSecret" label="Signing Secret" type="password" autoComplete="off" error={state.fieldErrors?.signingSecret} />
        <TextField name="appId" label="App ID (optional)" autoComplete="off" defaultValue={state.values?.appId ?? ""} error={state.fieldErrors?.appId} />
        <div className="sm:col-span-2">
          <FormError error={state.fieldErrors ? undefined : state.error} />
          <PendingButton size="sm" variant={configured ? "outline" : "default"} pendingLabel="Saving…">
            {configured ? "Replace credentials" : "Save Slack app"}
          </PendingButton>
        </div>
      </form>
    </div>
  );
}

// Workspace integrations ---------------------------------------------------------------------

export function SlackConnectButton({ slug, label = "Add to Slack" }: { slug: string; label?: string }) {
  const [state, action] = useActionState<R, FormData>(slackInstallAction, {});
  useEffect(() => {
    if (state.url) window.location.assign(state.url);
    else if (state.error) toast.error(state.error);
  }, [state]);
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <PendingButton size="sm" pendingLabel="Opening Slack…">
        <MessageSquareIcon data-icon="inline-start" />
        {label}
      </PendingButton>
    </form>
  );
}

export function TeamsChannelForm({ slug }: { slug: string }) {
  const [state, action] = useActionState<R, FormData>(connectTeamsChannelAction, {});
  useResult(state, { refresh: true });
  return (
    <form action={action} noValidate className="grid gap-4 sm:grid-cols-[2fr_1fr]">
      <WorkspaceField slug={slug} />
      <TextField name="url" label="Workflow webhook URL" autoComplete="off" spellCheck={false} error={state.fieldErrors?.url} description="From the Teams workflow “Post to a channel when a webhook request is received”." />
      <TextField name="channel" label="Channel name (for your reference)" placeholder="Engineering › General" defaultValue={state.values?.channel ?? ""} />
      <div className="sm:col-span-2">
        <PendingButton size="sm" pendingLabel="Sending a test…">
          Connect Teams channel
        </PendingButton>
      </div>
    </form>
  );
}

export function ChannelEventsForm({ slug, provider, events }: { slug: string; provider: "slack" | "teams"; events: { decisions: boolean; shipped: boolean } }) {
  const [state, action] = useActionState<R, FormData>(channelEventsAction, {});
  useResult(state);
  return (
    <form action={action} className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="provider" value={provider} />
      <p className="text-sm font-medium">Post to the channel</p>
      <div className="flex flex-wrap gap-4">
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox name="decisions" defaultChecked={events.decisions} />
          Decisions
        </Label>
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox name="shipped" defaultChecked={events.shipped} />
          Shipped work (people and agents)
        </Label>
      </div>
      <p className="text-xs text-muted-foreground">Only records the whole workspace can see are posted. Private and team-only records never are, because people in the channel may not be in TrueZehn.</p>
      <PendingButton variant="outline" size="sm" className="self-start">
        Save
      </PendingButton>
    </form>
  );
}

export function ChannelButtons({ slug, provider }: { slug: string; provider: "slack" | "teams" }) {
  const fields = { workspace: slug, provider };
  return (
    <div className="flex flex-wrap gap-2">
      <SmallAction action={testChannelAction} fields={fields} pendingLabel="Posting…">
        <SendIcon data-icon="inline-start" />
        Post a test
      </SmallAction>
      <SmallAction action={disconnectChannelAction} fields={fields} variant="ghost" confirmText={`Disconnect ${provider === "slack" ? "Slack" : "Teams"}? Channel posts${provider === "slack" ? " and Slack DMs" : ""} stop.`}>
        <UnplugIcon data-icon="inline-start" />
        Disconnect
      </SmallAction>
    </div>
  );
}

// Personal channels ---------------------------------------------------------------------------

export function TestMine({ slug, channel }: { slug: string; channel: "email" | "slack" | "teams" }) {
  return (
    <SmallAction action={testMineAction} fields={{ workspace: slug, channel }} pendingLabel="Sending…">
      <SendIcon data-icon="inline-start" />
      Send a test
    </SmallAction>
  );
}

export function Unlink({ slug, provider }: { slug: string; provider: "slack" | "teams" }) {
  return (
    <SmallAction action={unlinkAction} fields={{ workspace: slug, provider }} variant="ghost">
      Disconnect
    </SmallAction>
  );
}

export function MyTeamsForm({ slug }: { slug: string }) {
  const [state, action] = useActionState<R, FormData>(linkTeamsAction, {});
  useResult(state, { refresh: true });
  return (
    <form action={action} noValidate className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <TextField name="url" label="Your workflow webhook URL" autoComplete="off" spellCheck={false} error={state.fieldErrors?.url ?? state.error} description="From the Teams workflow “Send webhook alerts to a chat”. A test message is sent when you save." />
      <PendingButton size="sm" className="self-start" pendingLabel="Sending a test…">
        Connect Teams
      </PendingButton>
    </form>
  );
}

export function MySlackForm({ slug }: { slug: string }) {
  const [state, action] = useActionState<R, FormData>(linkSlackAction, {});
  useResult(state, { refresh: true });
  return (
    <form action={action} noValidate className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <TextField name="slackId" label="Your Slack member ID" placeholder="U04ABCDE12" autoComplete="off" spellCheck={false} error={state.fieldErrors?.slackId ?? state.error} description="In Slack: click your photo → Profile → ⋮ → Copy member ID." />
      <PendingButton size="sm" className="self-start" pendingLabel="Checking…">
        Connect Slack
      </PendingButton>
    </form>
  );
}

// Account: email verification ----------------------------------------------------------------

export function VerifyEmail({ email, verified, pending, configured }: { email: string | null; verified: boolean; pending: boolean; configured: boolean }) {
  const [sent, send] = useActionState<R, FormData>(sendEmailCodeAction, {});
  const [checked, check] = useActionState<R, FormData>(verifyEmailCodeAction, {});
  useResult(sent, { refresh: true });
  useResult(checked, { refresh: true });
  if (!email) return <p className="text-sm text-muted-foreground">Add an email in Profile to get notifications and password resets by email.</p>;
  if (verified)
    return (
      <p className="flex items-center gap-2 text-sm">
        <MailIcon className="size-4 text-muted-foreground" aria-hidden />
        {email} <Badge variant="success">Verified</Badge>
      </p>
    );
  if (!configured)
    return (
      <p className="text-sm text-muted-foreground">
        {email} <Badge variant="muted">Not verified</Badge> Email isn&apos;t set up on this instance yet, so nothing is sent to it.
      </p>
    );
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        {email} <Badge variant="attention">Not verified</Badge>
      </p>
      <p className="text-muted-foreground">We&apos;ll send a 6-digit code to confirm it&apos;s yours. Nothing else is emailed until then.</p>
      <form action={send}>
        <PendingButton variant="outline" size="sm" pendingLabel="Sending…">
          {pending || sent.ok ? "Send a new code" : "Send code"}
        </PendingButton>
      </form>
      {pending || sent.ok ? (
        <form action={check} noValidate className="flex flex-wrap items-end gap-2">
          <TextField name="code" label="Code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} error={checked.fieldErrors?.code ?? checked.error} />
          <PendingButton size="sm" pendingLabel="Checking…">
            Verify
          </PendingButton>
        </form>
      ) : null}
    </div>
  );
}

// Dead-letter view and invites ---------------------------------------------------------------

export function RetryButton({ slug, kind, id }: { slug: string; kind: "delivery" | "post"; id: string }) {
  return (
    <SmallAction action={retryProblemAction} fields={{ workspace: slug, kind, id }} pendingLabel="Retrying…">
      Retry now
    </SmallAction>
  );
}

export function EmailInviteForm({ slug, link, workspaceName }: { slug: string; link: string; workspaceName: string }) {
  const [state, action] = useActionState<R, FormData>(emailInviteAction, {});
  useResult(state);
  return (
    <form action={action} noValidate className="flex flex-wrap items-end gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="link" value={link} />
      <input type="hidden" name="workspaceName" value={workspaceName} />
      <TextField name="to" label="Or email it to" type="email" autoComplete="off" />
      <PendingButton variant="outline" size="sm" pendingLabel="Sending…">
        <MailIcon data-icon="inline-start" />
        Email invite
      </PendingButton>
    </form>
  );
}
