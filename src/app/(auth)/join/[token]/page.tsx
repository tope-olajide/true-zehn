import { CircleAlertIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard, AuthFormSkeleton } from "@/components/auth/auth-card";
import { AcceptInviteForm } from "@/components/auth/accept-invite-form";
import { RoleBadge } from "@/components/shared/role-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";
import { previewInvite } from "@/server/invites/service";

export const metadata: Metadata = { title: "Join a workspace", robots: { index: false, follow: false }, referrer: "no-referrer" };

const problems = {
  invalid: "This invite link isn't valid. Check you copied all of it, or ask for a new one.",
  expired: "This invite link has expired. Ask whoever sent it for a new one.",
  revoked: "This invite link was turned off. Ask whoever sent it for a new one.",
  used: "This invite link has already been used. Ask whoever sent it for a new one.",
} as const;

async function Join({ params }: { params: PageProps<"/join/[token]">["params"] }) {
  const { token } = await params;
  const [preview, me] = await Promise.all([previewInvite(token), getCurrentUser()]);

  if (preview.state !== "active") {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>Can&apos;t join with this link</AlertTitle>
          <AlertDescription>{problems[preview.state]}</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <Link href={me ? "/app" : "/sign-in"}>{me ? "Go to your workspaces" : "Sign in"}</Link>
        </Button>
      </div>
    );
  }

  const next = `/join/${token}`;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 rounded-lg border p-4">
        <p className="flex items-center gap-2 text-lg font-semibold">
          <UsersIcon className="size-5 text-primary" aria-hidden />
          {preview.workspaceName}
        </p>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Your role</dt>
          <dd>
            <RoleBadge role={preview.role} />
          </dd>
          {preview.teamName ? (
            <>
              <dt className="text-muted-foreground">Team</dt>
              <dd>{preview.teamName}</dd>
            </>
          ) : null}
          {preview.invitedBy ? (
            <>
              <dt className="text-muted-foreground">Invited by</dt>
              <dd>{preview.invitedBy}</dd>
            </>
          ) : null}
        </dl>
      </div>
      {me ? (
        <AcceptInviteForm token={token} name={me.name} username={me.username} />
      ) : (
        <div className="flex flex-col gap-3">
          <Button asChild size="lg">
            <Link href={`/register?next=${encodeURIComponent(next)}`}>Create an account to join</Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href={`/sign-in?next=${encodeURIComponent(next)}`}>I already have an account</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

export default function JoinPage(props: PageProps<"/join/[token]">) {
  return (
    <AuthCard title="You're invited" description="Join your team on TrueZehn.">
      <Suspense fallback={<AuthFormSkeleton fields={1} />}>
        <Join params={props.params} />
      </Suspense>
    </AuthCard>
  );
}
