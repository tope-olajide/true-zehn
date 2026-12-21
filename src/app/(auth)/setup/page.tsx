import { ShieldCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AuthCard, AuthFormSkeleton } from "@/components/auth/auth-card";
import { SetupForm } from "@/components/auth/setup-form";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { readFlags } from "@/server/platform/flags";

export const metadata: Metadata = { title: "Set up this instance", robots: { index: false } };

/** Reads the claimed marker from Blobs (never the database), so a public visit costs nothing. */
async function SetupBody() {
  await connection();
  const { claimed } = await readFlags();
  if (claimed) {
    return (
      <EmptyState
        icon={ShieldCheckIcon}
        title="This instance has an owner"
        description="Setup has already been completed. Sign in with your account instead."
        action={
          <Button asChild>
            <Link href="/sign-in">Sign in</Link>
          </Button>
        }
      />
    );
  }
  return <SetupForm />;
}

export default function SetupPage() {
  return (
    <AuthCard
      title="Set up TrueZehn"
      description="Claim this instance as its owner. You'll manage integrations, sign-up limits and usage limits."
    >
      <Suspense fallback={<AuthFormSkeleton fields={5} />}>
        <SetupBody />
      </Suspense>
    </AuthCard>
  );
}
