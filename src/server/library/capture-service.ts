import "server-only";
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { assertCan } from "@/server/authz/policy";
import { audit } from "@/server/audit";
import { getDb } from "@/server/db";
import { learningItems, personalAccessTokens, user, workspaceMembers, workspaces } from "@/server/db/schema";
import { CAPTURE_SCOPE } from "@/server/db/schema/agents";
import { ServiceError } from "@/server/errors";
import { hashToken, newToken } from "@/server/security/tokens";
import type { Actor } from "@/server/workspaces/service";
import { fetchSafe, FetchBlocked } from "./fetch-safe";
import { CAPTURE_PREFIX, captureTokenProblem, IMPORT_MAX_ROWS, parseCaptureBearer, parseFeed, type ImportRow } from "./imports";
import { guessType } from "./rules";

export type ImportResult = { added: number; duplicates: number; invalid: number; capped: number };

/** Adds imported links as private Inbox items (Completed when the source says read). Duplicates of your own saved links are skipped. */
export async function importRows(actor: Actor, rows: ImportRow[], invalid = 0): Promise<ImportResult> {
  assertCan(actor.role, "content.write");
  const db = getDb();
  const unique = [...new Map(rows.map((r) => [r.url, r])).values()];
  const capped = Math.max(0, unique.length - IMPORT_MAX_ROWS);
  const batch = unique.slice(0, IMPORT_MAX_ROWS);
  if (!batch.length) return { added: 0, duplicates: rows.length - unique.length, invalid, capped: 0 };
  const existing = await db
    .select({ url: learningItems.url })
    .from(learningItems)
    .where(and(eq(learningItems.ownerMemberId, actor.memberId), inArray(learningItems.url, batch.map((r) => r.url))));
  const have = new Set(existing.map((e) => e.url));
  const fresh = batch.filter((r) => !have.has(r.url));
  const now = new Date();
  for (let i = 0; i < fresh.length; i += 100) {
    await db.insert(learningItems).values(
      fresh.slice(i, i + 100).map((r) => ({
        workspaceId: actor.workspaceId,
        ownerMemberId: actor.memberId,
        type: guessType(r.url),
        title: r.title || new URL(r.url).hostname + new URL(r.url).pathname.replace(/\/$/, ""),
        url: r.url,
        siteName: new URL(r.url).hostname.replace(/^www\./, ""),
        topics: r.topics,
        notes: r.notes,
        visibility: "private" as const,
        status: r.completed ? ("completed" as const) : ("inbox" as const),
        savedAt: r.savedAt ?? now,
        completedAt: r.completed ? (r.savedAt ?? now) : null,
      })),
    );
  }
  return { added: fresh.length, duplicates: rows.length - unique.length + (batch.length - fresh.length), invalid, capped };
}

/** Fetches a feed now (through the SSRF guard) and imports its newest items. No background polling. */
export async function importFeed(actor: Actor, url: string): Promise<ImportResult & { title: string | null }> {
  let xml: string;
  try {
    const r = await fetchSafe(url);
    xml = r.body.toString("utf8");
  } catch (e) {
    throw new ServiceError(e instanceof FetchBlocked ? e.message : "The feed couldn't be fetched.", "feedUrl");
  }
  const feed = parseFeed(xml, 20);
  if (!feed.rows.length) throw new ServiceError("That doesn't look like an RSS or Atom feed with items.", "feedUrl");
  return { ...(await importRows(actor, feed.rows)), title: feed.title };
}

// Capture tokens for the browser extension ------------------------------------------------------

const MAX_TOKENS = 5;

export async function createCaptureToken(actor: Actor, name: string): Promise<{ token: string }> {
  assertCan(actor.role, "content.write");
  const label = name.trim().slice(0, 40) || "Browser extension";
  const db = getDb();
  const live = await db
    .select({ id: personalAccessTokens.id, scopes: personalAccessTokens.scopes })
    .from(personalAccessTokens)
    .where(and(eq(personalAccessTokens.memberId, actor.memberId), isNull(personalAccessTokens.revokedAt), gt(personalAccessTokens.expiresAt, new Date())));
  if (live.filter((t) => t.scopes.includes(CAPTURE_SCOPE)).length >= MAX_TOKENS) throw new ServiceError(`You can have ${MAX_TOKENS} capture tokens. Revoke one first.`, "name");
  const secret = newToken();
  await db.insert(personalAccessTokens).values({
    workspaceId: actor.workspaceId,
    memberId: actor.memberId,
    name: label,
    tokenHash: hashToken(secret),
    prefix: `${CAPTURE_PREFIX}${secret.slice(0, 4)}`,
    scopes: [CAPTURE_SCOPE],
    expiresAt: new Date(Date.now() + 365 * 86_400_000),
    createdBy: actor.userId,
  });
  await audit(db, { workspaceId: actor.workspaceId, actorId: actor.userId, action: "capture_token.created", targetType: "token", metadata: { name: label } });
  return { token: `${CAPTURE_PREFIX}${secret}` };
}

export async function listCaptureTokens(actor: Actor) {
  const rows = await getDb()
    .select({ id: personalAccessTokens.id, name: personalAccessTokens.name, prefix: personalAccessTokens.prefix, scopes: personalAccessTokens.scopes, expiresAt: personalAccessTokens.expiresAt, lastUsedAt: personalAccessTokens.lastUsedAt, createdAt: personalAccessTokens.createdAt })
    .from(personalAccessTokens)
    .where(and(eq(personalAccessTokens.memberId, actor.memberId), isNull(personalAccessTokens.revokedAt), sql`${personalAccessTokens.scopes} @> ${JSON.stringify([CAPTURE_SCOPE])}::jsonb`))
    .orderBy(desc(personalAccessTokens.createdAt));
  return rows;
}

export async function revokeCaptureToken(actor: Actor, id: string): Promise<void> {
  await getDb()
    .update(personalAccessTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(personalAccessTokens.id, id), eq(personalAccessTokens.memberId, actor.memberId)));
}

/** Resolves a capture token from an Authorization header to the person it belongs to. */
export async function authCapture(header: string | null): Promise<{ actor: Actor } | { status: 401 | 403; error: string }> {
  const secret = parseCaptureBearer(header);
  if (!secret) return { status: 401, error: "Send Authorization: Bearer tzct_… (create a token in Library → Capture and import)." };
  const db = getDb();
  const [row] = await db
    .select({
      id: personalAccessTokens.id,
      scopes: personalAccessTokens.scopes,
      expiresAt: personalAccessTokens.expiresAt,
      revokedAt: personalAccessTokens.revokedAt,
      memberId: workspaceMembers.id,
      role: workspaceMembers.role,
      memberStatus: workspaceMembers.status,
      userId: user.id,
      memberType: user.memberType,
      disabledAt: user.disabledAt,
      workspaceId: workspaces.id,
      slug: workspaces.slug,
    })
    .from(personalAccessTokens)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, personalAccessTokens.memberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .innerJoin(workspaces, eq(workspaces.id, personalAccessTokens.workspaceId))
    .where(eq(personalAccessTokens.tokenHash, hashToken(secret)))
    .limit(1);
  const problem = captureTokenProblem(row ?? null);
  if (problem) return problem;
  await db.update(personalAccessTokens).set({ lastUsedAt: new Date() }).where(eq(personalAccessTokens.id, row.id));
  return { actor: { userId: row.userId, memberId: row.memberId, workspaceId: row.workspaceId, workspaceSlug: row.slug, role: row.role } };
}
