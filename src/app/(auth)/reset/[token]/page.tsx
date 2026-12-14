import { CircleAlertIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard, AuthFormSkeleton } from "@/components/auth/auth-card";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { previewResetLink } from "@/server/admin/reset-links";

export const metadata: Metadata = { title: "Set a new password", robots: { index: false, follow: false }, referrer: "no-referrer" };

const problems = {
  invalid: "This reset link isn't valid. Check you copied all of it.",
  expired: "This reset link has expired. Ask the owner for a new one.",
  used: "This reset link has already been used. Ask the owner for a new one if you still need it.",
} as const;

async function Reset({ params }: { params: PageProps<"/reset/[token]">["params"] }) {
  const { token } = await params;
  const preview = await previewResetLink(token);
  if (preview.state !== "valid") {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>Can&apos;t use this link</AlertTitle>
          <AlertDescription>{problems[preview.state]}</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <Link href="/sign-in">Back to sign in</Link>
        </Button>
      </div>
    );
  }
  return <ResetPasswordForm token={token} username={preview.username} />;
}

export default function ResetPage(props: PageProps<"/reset/[token]">) {
  return (
    <AuthCard title="Set a new password" description="This link works once. You'll be signed out everywhere else.">
      <Suspense fallback={<AuthFormSkeleton fields={1} />}>
        <Reset params={props.params} />
      </Suspense>
    </AuthCard>
  );
}
