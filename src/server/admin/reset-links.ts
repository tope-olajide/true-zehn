import "server-only";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { getAuth } from "@/server/auth";
import { normalizeUsername } from "@/server/auth/rules";
import { getDb } from "@/server/db";
import { account, loginAttempts, passwordResetLinks, session, user } from "@/server/db/schema";
import { audit } from "@/server/audit";
import { ServiceError } from "@/server/errors";
import { hashToken, looksLikeToken, newToken } from "@/server/security/tokens";

export const RESET_LINK_HOURS = 24;

/**
 * Owner-issued, one-time password reset links (FR-092). Accounts have no required email, so the
 * owner hands the link over in person or by chat. Issuing a link cancels the user's earlier links.
 */
export async function issueResetLink(ownerId: string, rawUsername: string): Promise<{ token: string; name: string; username: string }> {
  const username = normalizeUsername(rawUsername);
  const db = getDb();
  const [target] = await db
    .select({ id: user.id, name: user.name, username: user.username, isDemoPersona: user.isDemoPersona, memberType: user.memberType })
    .from(user)
    .where(eq(user.username, username))
    .limit(1);
  if (!target || target.isDemoPersona || target.memberType !== "human")
    throw new ServiceError("No person with that username can sign in here.", "username");
  if (target.id === ownerId) throw new ServiceError("Change your own password from Account.", "username");

  const token = newToken();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(passwordResetLinks)
      .set({ expiresAt: now })
      .where(and(eq(passwordResetLinks.userId, target.id), isNull(passwordResetLinks.usedAt), gt(passwordResetLinks.expiresAt, now)));
    const [row] = await tx
      .insert(passwordResetLinks)
      .values({
        userId: target.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + RESET_LINK_HOURS * 3_600_000),
        createdBy: ownerId,
      })
      .returning({ id: passwordResetLinks.id });
    await audit(tx, { actorId: ownerId, action: "user.reset_link_issued", targetType: "user", targetId: target.id, metadata: { linkId: row.id } });
  });
  return { token, name: target.name, username: target.username ?? username };
}

export type ResetLinkRow = { id: string; name: string; username: string | null; createdAt: Date; expiresAt: Date; usedAt: Date | null };

export async function listRecentResetLinks(): Promise<ResetLinkRow[]> {
  return getDb()
    .select({
      id: passwordResetLinks.id,
      name: user.name,
      username: user.username,
      createdAt: passwordResetLinks.createdAt,
      expiresAt: passwordResetLinks.expiresAt,
      usedAt: passwordResetLinks.usedAt,
    })
    .from(passwordResetLinks)
    .innerJoin(user, eq(user.id, passwordResetLinks.userId))
    .orderBy(desc(passwordResetLinks.createdAt))
    .limit(10);
}

export type ResetPreview = { state: "valid"; username: string | null } | { state: "invalid" | "expired" | "used" };

export async function previewResetLink(token: string): Promise<ResetPreview> {
  if (!looksLikeToken(token)) return { state: "invalid" };
  const [row] = await getDb()
    .select({ expiresAt: passwordResetLinks.expiresAt, usedAt: passwordResetLinks.usedAt, username: user.username })
    .from(passwordResetLinks)
    .innerJoin(user, eq(user.id, passwordResetLinks.userId))
    .where(eq(passwordResetLinks.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) return { state: "invalid" };
  if (row.usedAt) return { state: "used" };
  if (row.expiresAt.getTime() <= Date.now()) return { state: "expired" };
  return { state: "valid", username: row.username };
}

/** Sets the new password, signs the user out everywhere, clears any lockout, and burns the link. */
export async function consumeResetLink(token: string, newPassword: string): Promise<{ username: string | null }> {
  if (!looksLikeToken(token)) throw new ServiceError("This reset link isn't valid.");
  const ctx = await getAuth().$context;
  const hashed = await ctx.password.hash(newPassword);
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    const [link] = await tx
      .select({ id: passwordResetLinks.id, userId: passwordResetLinks.userId, expiresAt: passwordResetLinks.expiresAt, usedAt: passwordResetLinks.usedAt })
      .from(passwordResetLinks)
      .where(eq(passwordResetLinks.tokenHash, hashToken(token)))
      .for("update")
      .limit(1);
    if (!link) throw new ServiceError("This reset link isn't valid.");
    if (link.usedAt) throw new ServiceError("This reset link has already been used. Ask the owner for a new one.");
    if (link.expiresAt.getTime() <= Date.now()) throw new ServiceError("This reset link has expired. Ask the owner for a new one.");
    const updated = await tx
      .update(account)
      .set({ password: hashed, updatedAt: new Date() })
      .where(and(eq(account.userId, link.userId), eq(account.providerId, "credential")))
      .returning({ id: account.id });
    if (!updated.length) throw new ServiceError("This account has no password to reset.");
    // Sign out everywhere. Cached session cookies expire within 5 minutes (cookieCache maxAge).
    await tx.delete(session).where(eq(session.userId, link.userId));
    await tx.update(passwordResetLinks).set({ usedAt: new Date() }).where(eq(passwordResetLinks.id, link.id));
    const [u] = await tx.select({ username: user.username }).from(user).where(eq(user.id, link.userId)).limit(1);
    if (u?.username) await tx.delete(loginAttempts).where(eq(loginAttempts.identifier, u.username));
    await audit(tx, { actorId: link.userId, action: "user.password_reset", targetType: "user", targetId: link.userId, metadata: { linkId: link.id } });
    return { username: u?.username ?? null };
  });
  return result;
}
