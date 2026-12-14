import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard, AuthFormSkeleton } from "@/components/auth/auth-card";
import { SignInCodeForm } from "@/components/auth/two-factor-forms";

export const metadata: Metadata = { title: "Two-factor code" };

async function Form({ searchParams }: { searchParams: PageProps<"/two-factor">["searchParams"] }) {
  const { next } = await searchParams;
  return <SignInCodeForm next={typeof next === "string" ? next : "/app"} />;
}

/** Sign-in step two for accounts with two-factor on (Task 34). */
export default function TwoFactorPage(props: PageProps<"/two-factor">) {
  return (
    <AuthCard
      title="Enter your code"
      description="Open your authenticator app and enter the 6-digit code for TrueZehn, or use one of your backup codes."
      footer={
        <Link href="/sign-in" className="font-medium text-primary underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      }
    >
      <Suspense fallback={<AuthFormSkeleton />}>
        <Form searchParams={props.searchParams} />
      </Suspense>
    </AuthCard>
  );
}
