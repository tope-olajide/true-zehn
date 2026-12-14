import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { ForgotForm } from "@/components/auth/forgot-form";

export const metadata: Metadata = { title: "Forgot password" };

/** Static page (no database on render); the form's action does the work. */
export default function ForgotPage() {
  return (
    <AuthCard
      title="Reset your password"
      description="If your account has a verified email, we'll send a one-time link. Otherwise, ask your TrueZehn owner for a reset link."
      footer={
        <Link href="/sign-in" className="font-medium text-primary underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      }
    >
      <ForgotForm />
    </AuthCard>
  );
}
