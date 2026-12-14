import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { and, desc, eq, gte, isNull } from "drizzle-orm";
import { z } from "zod";
import { captureActivity, myTeams, visibleTo } from "@/server/activity/service";
import { apiActivities } from "@/server/api/read";
import { apiIdempotencyKey } from "@/server/api/rules";
import type { ApiAuth } from "@/server/api/service";
import { getDb } from "@/server/db";
import { activities, user, workspaceMembers, workspaces } from "@/server/db/schema";
import type { ApiScope } from "@/server/db/schema/agents";
import { postUpdate, visibleGoals } from "@/server/goals/service";
import { searchMemory } from "@/server/memory/service";
import { briefingMarkdown, driftCheck, terms, type DriftRecord } from "./drift";
import { TOOL_SCOPES, toolAllowed } from "./scopes";

/**
 * TrueZehn MCP server (Task 33, FR-055, FR-068, FR-100). Each tool needs a scope on the caller's
 * API key, and runs as the key's owner: a person's own access, or an agent teammate's own (agents
 * never inherit a human's). Reads and two narrow writes; no deletes.
 */

type Ctx = { auth: ApiAuth; origin: string };
const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const denied = (scope: ApiScope) => ({ isError: true, content: [{ type: "text" as const, text: `This key doesn't have the ${scope} permission. Ask its owner to create a key that does.` }] });


const fieldsText = (f: unknown) => (f && typeof f === "object" ? Object.values(f as Record<string, unknown>).filter((v) => typeof v === "string").join(". ") : "");

async function memoryRecords(c: Ctx, q = "") {
  return searchMemory(c.auth.actor, { q, type: null, projectId: null, topic: null, status: "all" });
}

export async function briefingFor(c: Ctx, topic: string | null): Promise<string> {
  const { actor } = c.auth;
  const base = `${c.origin}/w/${actor.workspaceSlug}`;
  const db = getDb();
  const teamIds = (await myTeams(actor)).map((t) => t.id);
  const [mem, goals, blockers, shipped, [ws]] = await Promise.all([
    memoryRecords(c, topic ?? ""),
    visibleGoals(actor),
    db.select({ id: activities.id, title: activities.title, who: user.name }).from(activities).innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId)).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(and(visibleTo(actor, teamIds), eq(activities.kind, "blocker"), isNull(activities.resolvedAt))).orderBy(desc(activities.occurredAt)).limit(10),
    db.select({ id: activities.id, title: activities.title, at: activities.occurredAt }).from(activities).where(and(visibleTo(actor, teamIds), eq(activities.kind, "shipped"), gte(activities.occurredAt, new Date(Date.now() - 14 * 86_400_000)))).orderBy(desc(activities.occurredAt)).limit(10),
    db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, actor.workspaceId)).limit(1),
  ]);
  const topicTerms = topic ? new Set(terms(topic)) : null;
  const onTopic = (s: string) => !topicTerms || terms(s).some((t) => topicTerms.has(t));
  const active = mem.filter((m) => m.status === "active");
  return briefingMarkdown({
    workspace: ws?.name ?? actor.workspaceSlug,
    topic,
    decisions: active.filter((m) => m.type === "decision").slice(0, 12).map((m) => ({ title: m.title, decidedOn: m.decidedOn, href: `${base}/memory/${m.id}` })),
    processes: active.filter((m) => m.type === "process").slice(0, 8).map((m) => ({ title: m.title, href: `${base}/memory/${m.id}` })),
    goals: goals.filter((g) => g.status !== "done" && onTopic(g.title)).slice(0, 10).map((g) => ({ title: g.title, status: g.status, progress: Math.round(g.progress), href: `${base}/goals/${g.id}` })),
    blockers: blockers.filter((b) => onTopic(b.title)).map((b) => ({ title: b.title, who: b.who, href: `${base}/activity/${b.id}` })),
    shipped: shipped.filter((s) => onTopic(s.title)).map((s) => ({ title: s.title, date: s.at.toISOString().slice(0, 10), href: `${base}/activity/${s.id}` })),
  });
}

export async function driftFor(c: Ctx, plan: string) {
  const mem = await memoryRecords(c);
  const records: DriftRecord[] = mem.filter((m) => m.type === "decision" || m.type === "process" || m.type === "lesson").map((m) => ({ id: m.id, type: m.type, title: m.title, text: fieldsText(m.fields), status: m.status, decidedOn: m.decidedOn }));
  const r = driftCheck(plan, records);
  const link = (id: string) => `${c.origin}/w/${c.auth.actor.workspaceSlug}/memory/${id}`;
  return { ...r, conflicts: r.conflicts.map((f) => ({ ...f, url: link(f.id) })), replaced: r.replaced.map((f) => ({ ...f, url: link(f.id) })), follow: r.follow.map((f) => ({ ...f, url: link(f.id) })), checked: records.length };
}

export function buildServer(c: Ctx): McpServer {
  const server = new McpServer({ name: "truezehn", version: "1.0.0" }, { instructions: "TrueZehn is your team's daily briefing and long-term memory. Start with agent_briefing, run drift_check on your plan before you change anything, and log_work when you finish." });
  const can = (tool: string) => toolAllowed(c.auth.scopes, tool);
  const log = (tool: string) => console.info("mcp tool", tool, c.auth.actor.workspaceSlug, c.auth.actor.memberId);

  server.registerTool("whoami", { description: "Who this key acts as (workspace, role, permissions). Read-only." }, async () => {
    log("whoami");
    return text(JSON.stringify({ workspace: c.auth.actor.workspaceSlug, role: c.auth.actor.role, agent: c.auth.isAgent, scopes: c.auth.scopes }));
  });

  server.registerTool(
    "agent_briefing",
    { description: "Context pack for an agent starting work: decisions to respect, how the team works, goals in flight, open blockers and what shipped lately, each with a link. Read-only.", inputSchema: { topic: z.string().max(120).optional().describe("Narrow to a topic, like 'billing' or 'search'") } },
    async ({ topic }) => {
      if (!can("agent_briefing")) return denied(TOOL_SCOPES.agent_briefing);
      log("agent_briefing");
      return text(await briefingFor(c, topic?.trim() || null));
    },
  );

  server.registerTool(
    "drift_check",
    { description: "Checks a proposed plan against recorded decisions and processes. Returns conflicts (a decision says not to do this), replaced approaches, and related records to follow, each with the matched words and a link. Deterministic. Read-only.", inputSchema: { plan: z.string().min(10).max(4000).describe("What you intend to do, in plain words") } },
    async ({ plan }) => {
      if (!can("drift_check")) return denied(TOOL_SCOPES.drift_check);
      log("drift_check");
      return text(JSON.stringify(await driftFor(c, plan), null, 2));
    },
  );

  server.registerTool(
    "list_activity",
    { description: "Recent activity the key can see, newest first. Read-only.", inputSchema: { kind: z.enum(["shipped", "progress", "decision", "blocker", "plan", "action"]).optional(), since: z.string().optional().describe("ISO date"), limit: z.number().int().min(1).max(100).optional() } },
    async (a) => {
      if (!can("list_activity")) return denied(TOOL_SCOPES.list_activity);
      log("list_activity");
      const q = new URLSearchParams();
      if (a.kind) q.set("kind", a.kind);
      if (a.since) q.set("since", a.since);
      q.set("limit", String(a.limit ?? 30));
      return text(JSON.stringify(await apiActivities(c.auth.actor, q)));
    },
  );

  server.registerTool("list_goals", { description: "Active goals the key can see, with status and progress. Read-only." }, async () => {
    if (!can("list_goals")) return denied(TOOL_SCOPES.list_goals);
    log("list_goals");
    const g = await visibleGoals(c.auth.actor);
    return text(JSON.stringify(g.map((x) => ({ id: x.id, title: x.title, status: x.status, progress: Math.round(x.progress), owner: x.ownerName, team: x.teamName }))));
  });

  server.registerTool(
    "search_memory",
    { description: "Searches decisions, lessons and processes the key can see. Read-only.", inputSchema: { q: z.string().min(2).max(200) } },
    async ({ q }) => {
      if (!can("search_memory")) return denied(TOOL_SCOPES.search_memory);
      log("search_memory");
      const r = await memoryRecords(c, q);
      return text(JSON.stringify(r.slice(0, 20).map((m) => ({ id: m.id, type: m.type, title: m.title, status: m.status, decided_on: m.decidedOn, snippet: m.snippet }))));
    },
  );

  server.registerTool(
    "log_work",
    { description: "Logs finished work, a decision or a blocker in TrueZehn as this key's owner. Visible to the workspace unless private. Tell the user what you logged. Pass an idempotency_key so a retry doesn't log twice.", inputSchema: { kind: z.enum(["shipped", "progress", "decision", "blocker", "plan"]), title: z.string().min(3).max(160), body: z.string().max(4000).optional(), url: z.url().optional(), visibility: z.enum(["private", "workspace"]).optional(), idempotency_key: z.string().min(8).max(200).optional() } },
    async (a) => {
      if (!can("log_work")) return denied(TOOL_SCOPES.log_work);
      log("log_work");
      const r = await captureActivity(c.auth.actor, { kind: a.kind, title: a.title, body: a.body ?? null, url: a.url ?? null, teamId: null, projectId: null, newProjectName: null, visibility: a.visibility ?? "workspace", assigneeMemberId: null, dueOn: null, followsUpId: null, idempotencyKey: apiIdempotencyKey(c.auth.tokenId, a.idempotency_key ?? null, crypto.randomUUID()) });
      return text(JSON.stringify({ id: r.id, duplicate: r.duplicate, url: `${c.origin}/w/${c.auth.actor.workspaceSlug}/activity/${r.id}` }));
    },
  );

  server.registerTool(
    "post_goal_update",
    { description: "Posts a progress update on a goal the key's owner owns or contributes to. Followers are notified, so show the user the text first.", inputSchema: { goal_id: z.uuid(), status: z.enum(["not_started", "on_track", "at_risk", "off_track", "done"]), body: z.string().min(3).max(4000), progress: z.number().min(0).max(100).optional(), confidence: z.number().int().min(1).max(10).optional() } },
    async (a) => {
      if (!can("post_goal_update")) return denied(TOOL_SCOPES.post_goal_update);
      log("post_goal_update");
      try {
        const r = await postUpdate(c.auth.actor, a.goal_id, { body: a.body, status: a.status, progress: a.progress ?? null, currentValue: null, confidence: a.confidence ?? null, aiDrafted: true });
        return text(JSON.stringify({ id: r.id }));
      } catch (e) {
        return { isError: true, content: [{ type: "text" as const, text: e instanceof Error ? e.message : "Couldn't post the update." }] };
      }
    },
  );
  return server;
}
