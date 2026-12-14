"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { audit } from "@/server/audit";
import { getDb } from "@/server/db";
import { getAuth } from "./index";
import { requireUser } from "./session";

/** Two-factor (Task 34): TOTP from an authenticator app, with one-time backup codes. */
export type TwoFactorState = { error?: string; ok?: boolean; message?: string; totpURI?: string; secret?: string; backupCodes?: string[]; step?: "verify" | "done" };

const code = (fd: FormData) => String(fd.get("code") ?? "").replace(/\s+/g, "");
const msg = (e: unknown, fallback: string) => (e instanceof APIError ? (e.statusCode === 429 ? "Too many tries. Wait a few minutes." : e.statusCode === 400 || e.statusCode === 401 ? "That code or password isn't right." : fallback) : fallback);

/** Sign-in step two: the code from the app, or a backup code. */
export async function verifySignInCodeAction(_prev: TwoFactorState, fd: FormData): Promise<TwoFactorState> {
  const c = code(fd);
  const next = String(fd.get("next") ?? "/app");
  const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/app";
  try {
    const h = await headers();
    if (/^\d{6}$/.test(c)) await getAuth().api.verifyTOTP({ body: { code: c, trustDevice: fd.get("trust") === "on" }, headers: h });
    else if (/^[A-Za-z0-9-]{8,20}$/.test(c)) await getAuth().api.verifyBackupCode({ body: { code: c, trustDevice: fd.get("trust") === "on" }, headers: h });
    else return { error: "Enter the 6-digit code from your app, or a backup code." };
  } catch (e) {
    return { error: msg(e, "That sign-in expired. Start again from Sign in.") };
  }
  redirect(safe);
}

/** Starts setup: checks the password and returns the secret to add to an authenticator app. */
export async function enableTwoFactorAction(_prev: TwoFactorState, fd: FormData): Promise<TwoFactorState> {
  const password = String(fd.get("password") ?? "");
  if (!password) return { error: "Enter your password." };
  try {
    const r = await getAuth().api.enableTwoFactor({ body: { password }, headers: await headers() });
    if (!("totpURI" in r)) return { error: "Two-factor couldn't be set up. Try again." };
    const secret = new URL(r.totpURI).searchParams.get("secret") ?? "";
    return { step: "verify", totpURI: r.totpURI, secret, backupCodes: r.backupCodes };
  } catch (e) {
    return { error: msg(e, "Two-factor couldn't be set up. Try again.") };
  }
}

/** Finishes setup: the first code from the app turns two-factor on. */
export async function confirmTwoFactorAction(prev: TwoFactorState, fd: FormData): Promise<TwoFactorState> {
  const c = code(fd);
  if (!/^\d{6}$/.test(c)) return { ...prev, error: "Enter the 6-digit code from your app." };
  try {
    await getAuth().api.verifyTOTP({ body: { code: c }, headers: await headers() });
    const me = await requireUser();
    await audit(getDb(), { actorId: me.id, action: "account.two_factor_enabled", targetType: "user", targetId: me.id });
    return { step: "done", ok: true, message: "Two-factor is on. Keep your backup codes somewhere safe." };
  } catch (e) {
    return { ...prev, error: msg(e, "That code didn't work. Check your phone's clock and try again.") };
  }
}

export async function disableTwoFactorAction(_prev: TwoFactorState, fd: FormData): Promise<TwoFactorState> {
  const password = String(fd.get("password") ?? "");
  if (!password) return { error: "Enter your password." };
  try {
    await getAuth().api.disableTwoFactor({ body: { password }, headers: await headers() });
    const me = await requireUser();
    await audit(getDb(), { actorId: me.id, action: "account.two_factor_disabled", targetType: "user", targetId: me.id });
    return { ok: true, message: "Two-factor is off." };
  } catch (e) {
    return { error: msg(e, "Two-factor couldn't be turned off.") };
  }
}
