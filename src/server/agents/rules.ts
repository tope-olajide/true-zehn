/** Agent token and payload rules (FR-099). Pure and function-safe. */
import { z } from "zod";

export const TOKEN_PREFIX = "tzat_";
export const TOKEN_RE = /^tzat_[A-Za-z0-9_-]{43}$/;

export type TokenScope = "checkins:write" | "activities:write";

/** What the Blobs token index holds per token hash (no secrets). */
export type TokenEntry = {
  tokenId: string;
  workspaceId: string;
  memberId: string;
  scopes: TokenScope[];
  expiresAt: string;
  revoked?: boolean;
};

export function parseBearer(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return m && TOKEN_RE.test(m[1]) ? m[1] : null;
}

/**
 * A token may act only within its own scopes, while unexpired and unrevoked. Agents never
 * inherit their creator's role: the token's scopes are the whole of what it can do.
 */
export function tokenAllows(entry: TokenEntry | null, scope: TokenScope, now = new Date()): { ok: true } | { ok: false; status: 401 | 403; error: string } {
  if (!entry || entry.revoked) return { ok: false, status: 401, error: "Invalid or revoked token." };
  if (Date.parse(entry.expiresAt) <= now.getTime()) return { ok: false, status: 401, error: "Token expired." };
  if (!entry.scopes.includes(scope)) return { ok: false, status: 403, error: `Token lacks the ${scope} scope.` };
  return { ok: true };
}

const slug = z.string().trim().regex(/^[a-z0-9-]{1,60}$/, "Use a team or project slug.");
const username = z.string().trim().toLowerCase().regex(/^[a-z0-9._]{3,30}$/, "Use a username.");
const text = (max: number) => z.string().trim().max(max).optional();

export const agentCheckinSchema = z
  .object({
    date: z.iso.date().optional(),
    team: slug.optional(),
    progress: text(4000),
    plan: text(2000),
    blockers: z.array(z.object({ text: z.string().trim().min(1).max(500), waitingOn: username.optional() })).max(5).optional(),
    learning: text(2000),
    visibility: z.enum(["team", "workspace"]).optional(),
  })
  .strict()
  .refine((v) => v.progress || v.plan || v.blockers?.length, "Send progress, a plan, or a blocker.");
export type AgentCheckin = z.infer<typeof agentCheckinSchema>;

export const agentActivitySchema = z
  .object({
    id: z.string().trim().regex(/^[A-Za-z0-9._:-]{1,80}$/, "Send a stable id (it makes retries safe)."),
    kind: z.enum(["shipped", "progress", "decision", "blocker", "plan"]),
    title: z.string().trim().min(3).max(160),
    body: text(4000),
    url: z.url({ protocol: /^https?$/ }).max(2000).optional(),
    team: slug.optional(),
    project: slug.optional(),
    visibility: z.enum(["team", "workspace"]).optional(),
    occurredAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();
export type AgentActivity = z.infer<typeof agentActivitySchema>;
