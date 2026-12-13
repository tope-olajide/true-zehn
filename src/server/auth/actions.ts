"use server";

import { timingSafeEqual } from "node:crypto";
import { APIError } from "better-auth/api";
import { and, count, eq, gte } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { auditLogs, instanceSettings, user } from "@/server/db/schema";
import { consumeResetLink } from "@/server/admin/reset-links";
import { ServiceError } from "@/server/errors";
import { previewInvite } from "@/server/invites/service";
import { readFlags, writeFlags } from "@/server/platform/flags";
import { getAuth } from ".";
import {
  normalizeUsername,
  placeholderEmail,
  registerSchema,
  setupSchema,
  signInSchema,
  signupCapProblem,
  utcDayStart,
} from "./rules";
import { getCurrentUser, safeNext } from "./session";

export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

function fields(formData: FormData, names: string[]): Record<string, string> {
  return Object.fromEntries(names.map((n) => [n, String(formData.get(n) ?? "")]));
}

function zodFieldErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const key = String(i.path[0] ?? "form");
    out[key] ??= i.message;
  }
  return out;
}

function apiErrorCode(e: unknown): string | undefined {
  if (e instanceof APIError) return (e.body as { code?: string } | undefined)?.code;
  return undefined;
}

const DEFAULT_LIMITS = { dailySignups: 2, totalSignups: 15 };

async function selfSignupCounts(now: Date) {
  const db = getDb();
  const base = and(eq(user.instanceRole, "user"), eq(user.isJudge, false), eq(user.isDemoPersona, false), eq(user.memberType, "human"));
  const [[total], [today]] = await Promise.all([
    db.select({ n: count() }).from(user).where(base),
    db.select({ n: count() }).from(user).where(and(base, gte(user.createdAt, utcDayStart(now)))),
  ]);
  return { total: total.n, today: today.n };
}

async function readLimits() {
  const [row] = await getDb().select({ limits: instanceSettings.limits }).from(instanceSettings).limit(1);
  return { ...DEFAULT_LIMITS, ...(row?.limits ?? {}) };
}

type NewAccount = { username: string; name: string; email?: string; password: string };

/** Creates a user through Better Auth (server call, so the public sign-up block does not apply). */
async function createAccount(input: NewAccount): Promise<{ userId: string } | { error: FormState }> {
  try {
    const res = await getAuth().api.signUpEmail({
      body: {
        username: input.username,
        name: input.name,
        email: input.email ?? placeholderEmail(crypto.randomUUID()),
        password: input.password,
      },
      headers: await headers(),
    });
    if (!input.email) {
      await getDb().update(user).set({ emailIsPlaceholder: true }).where(eq(user.id, res.user.id));
    }
    return { userId: res.user.id };
  } catch (e) {
    const code = apiErrorCode(e);
    if (code === "USERNAME_IS_ALREADY_TAKEN" || code === "USERNAME_IS_ALREADY_TAKEN_PLEASE_TRY_ANOTHER")
      return { error: { fieldErrors: { username: "That username is taken. Try another." } } };
    if (code === "USER_ALREADY_EXISTS" || code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL")
      return { error: { fieldErrors: { email: "An account already uses that email." } } };
    if (code === "PASSWORD_TOO_SHORT" || code === "PASSWORD_TOO_LONG")
      return { error: { fieldErrors: { password: (e as APIError).message } } };
    console.error("sign-up failed", code ?? e);
    return { error: { error: "We couldn't create the account. Please try again." } };
  }
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = fields(formData, ["username", "name", "email", "password", "website", "next"]);
  const shown = { username: values.username, name: values.name, email: values.email };

  const parsed = registerSchema.safeParse(values);
  if (!parsed.success) {
    const fe = zodFieldErrors(parsed.error.issues);
    // Honeypot: answer like a generic failure without explaining.
    if (fe.website) return { error: "We couldn't create the account. Please try again.", values: shown };
    return { fieldErrors: fe, values: shown };
  }

  // Low-power check reads Blobs only, so a closed instance never wakes the database.
  const flags = await readFlags();
  if (flags.lowPower) {
    return { error: "Sign-ups are paused on this demo instance right now. Explore the sample workspace instead.", values: shown };
  }

  const inviteToken = /^\/join\/([A-Za-z0-9_-]{43})$/.exec(values.next)?.[1];
  const invited = inviteToken ? (await previewInvite(inviteToken)).state === "active" : false;
  const capProblem = signupCapProblem(await selfSignupCounts(new Date()), await readLimits(), { invited });
  if (capProblem) return { error: capProblem, values: shown };

  const result = await createAccount(parsed.data);
  if ("error" in result) return { ...result.error, values: shown };

  redirect(safeNext(values.next));
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = fields(formData, ["identifier", "password", "next"]);
  const shown = { identifier: values.identifier };
  const parsed = signInSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values: shown };

  const { identifier, password } = parsed.data;
  let needsCode = false;
  try {
    const h = await headers();
    const res: unknown = identifier.includes("@") ? await getAuth().api.signInEmail({ body: { email: identifier, password }, headers: h }) : await getAuth().api.signInUsername({ body: { username: normalizeUsername(identifier), password }, headers: h });
    // Two-factor accounts get no session yet: a short-lived cookie, then the code page.
    needsCode = Boolean(res && typeof res === "object" && "twoFactorRedirect" in res && (res as { twoFactorRedirect?: boolean }).twoFactorRedirect);
  } catch (e) {
    if (e instanceof APIError && e.statusCode === 429) return { error: e.message, values: shown };
    if (e instanceof APIError && (e.statusCode === 401 || e.statusCode === 400 || e.statusCode === 403)) {
      return { error: "That username or password isn't right.", values: shown };
    }
    console.error("sign-in failed", apiErrorCode(e) ?? e);
    return { error: "We couldn't sign you in. Please try again.", values: shown };
  }
  if (needsCode) redirect(`/two-factor?next=${encodeURIComponent(safeNext(values.next))}`);
  redirect(safeNext(values.next));
}

export async function signOutAction(): Promise<void> {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/sign-in");
}

function tokenMatches(given: string): boolean {
  const expected = process.env.INSTANCE_SETUP_TOKEN;
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Owner claims the instance once with INSTANCE_SETUP_TOKEN (FR-093). */
export async function claimInstanceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = fields(formData, ["token", "username", "name", "email", "password", "website"]);
  const shown = { username: values.username, name: values.name, email: values.email };

  // Token check first: wrong tokens never reach the database.
  if (!tokenMatches(values.token.trim())) return { fieldErrors: { token: "That setup token isn't right." }, values: shown };
  if ((await readFlags()).claimed) return { error: "This instance already has an owner. Sign in instead." };

  const parsed = setupSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values: shown };

  const db = getDb();
  const [existing] = await db.select({ claimedAt: instanceSettings.claimedAt }).from(instanceSettings).limit(1);
  if (existing?.claimedAt) {
    await writeFlags({ claimed: true });
    return { error: "This instance already has an owner. Sign in instead." };
  }

  const result = await createAccount(parsed.data);
  if ("error" in result) return { ...result.error, values: shown };

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(user).set({ instanceRole: "owner" }).where(eq(user.id, result.userId));
    await tx
      .insert(instanceSettings)
      .values({ id: 1, claimedAt: now, ownerUserId: result.userId, updatedAt: now })
      .onConflictDoUpdate({ target: instanceSettings.id, set: { claimedAt: now, ownerUserId: result.userId, updatedAt: now } });
    await tx.insert(auditLogs).values({ actorId: result.userId, action: "instance.claimed", targetType: "instance", targetId: "1" });
  });
  await writeFlags({ claimed: true });
  redirect("/app");
}

/** Account settings: display name and optional real email (replaces the placeholder). */
export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await getCurrentUser();
  if (!me) redirect("/sign-in");
  const values = fields(formData, ["name", "email"]);
  const parsed = registerSchema.pick({ name: true, email: true }).safeParse(values);
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error.issues), values };

  const db = getDb();
  const email = parsed.data.email;
  if (email && email !== me.email) {
    const [taken] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
    if (taken && taken.id !== me.id) return { fieldErrors: { email: "An account already uses that email." }, values };
  }
  await db
    .update(user)
    .set({
      name: parsed.data.name,
      // A changed address must be verified again before anything is emailed to it.
      ...(email && email !== me.email ? { email, emailIsPlaceholder: false, emailVerified: false } : {}),
      updatedAt: new Date(),
    })
    .where(eq(user.id, me.id));
  return { values: { name: parsed.data.name, email: email ?? "" }, error: undefined, fieldErrors: {} };
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = fields(formData, ["currentPassword", "newPassword"]);
  const parsed = registerSchema.pick({ password: true }).safeParse({ password: values.newPassword });
  if (!parsed.success) return { fieldErrors: { newPassword: parsed.error.issues[0]?.message ?? "Invalid password." } };
  try {
    await getAuth().api.changePassword({
      body: { currentPassword: values.currentPassword, newPassword: parsed.data.password, revokeOtherSessions: true },
      headers: await headers(),
    });
  } catch (e) {
    if (e instanceof APIError && (e.statusCode === 400 || e.statusCode === 401))
      return { fieldErrors: { currentPassword: "That isn't your current password." } };
    return { error: "We couldn't change the password. Please try again." };
  }
  return { error: undefined, values: { done: "1" } };
}

export async function revokeOtherSessionsAction(): Promise<void> {
  await getAuth().api.revokeOtherSessions({ headers: await headers() });
  redirect("/account?revoked=1");
}

/** Sets a new password from an owner-issued reset link, then sends the person to sign in. */
export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const parsed = registerSchema.pick({ password: true }).safeParse({ password: String(formData.get("password") ?? "") });
  if (!parsed.success) return { fieldErrors: { password: parsed.error.issues[0]?.message ?? "Invalid password." } };
  let username: string | null;
  try {
    ({ username } = await consumeResetLink(token, parsed.data.password));
  } catch (e) {
    if (e instanceof ServiceError) return { error: e.message };
    console.error("password reset failed", e);
    return { error: "We couldn't reset the password. Please try again." };
  }
  redirect(`/sign-in?reset=1${username ? `&u=${encodeURIComponent(username)}` : ""}`);
}
