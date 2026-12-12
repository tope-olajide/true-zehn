import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard, AuthFormSkeleton } from "@/components/auth/auth-card";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

async function Form({ searchParams }: { searchParams: PageProps<"/sign-in">["searchParams"] }) {
  const { next, reset, u } = await searchParams;
  return (
    <SignInForm
      next={typeof next === "string" ? next : undefined}
      notice={reset === "1" ? "Password updated. Sign in with your new password." : undefined}
      defaultIdentifier={typeof u === "string" ? u : undefined}
    />
  );
}

export default function SignInPage(props: PageProps<"/sign-in">) {
  return (
    <AuthCard
      title="Sign in to TrueZehn"
      description="Pick up where your team left off."
      footer={
        <span className="flex flex-col gap-1">
          <Link href="/forgot" className="font-medium text-primary underline-offset-4 hover:underline">
            Forgot your password?
          </Link>
          <span>
          New here?{" "}
          <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
            Create an account
          </Link>
          </span>
        </span>
      }
    >
      <Suspense fallback={<AuthFormSkeleton />}>
        <Form searchParams={props.searchParams} />
      </Suspense>
    </AuthCard>
  );
}
