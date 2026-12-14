import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { answerAskQuestion, prepareAsk } from "@/server/ask/service";
import { slackApp } from "@/server/channels/config";
import { slackApi } from "@/server/channels/providers";
import { actorToday, myCheckinDay, saveCheckin } from "@/server/checkins/service";
import { getDb } from "@/server/db";
import { integrationConnections, memberIdentityLinks, user, workspaceMembers, workspaces } from "@/server/db/schema";
import { decrypt } from "@/server/github/crypto";
import { ForbiddenError } from "@/server/authz/policy";
import { ServiceError } from "@/server/errors";
import { postUpdate, visibleGoals } from "@/server/goals/service";
import type { Actor } from "@/server/workspaces/service";
import { answerMessage, checkinModal, HELP_TEXT, isSlackResponseUrl, parseCheckinSubmission, parseCommand, parseUpdateSubmission, updateModal } from "./rules";

/**
 * /truezehn in Slack (Task 29): check-ins and goal updates through modals, and Ask Zehn answers
 * as ephemeral messages. Every request is signed by Slack (checked in the route), and the Slack
 * user must have linked their Slack account in TrueZehn; then they act with exactly their own
 * TrueZehn permissions.
 */

export async function slackSigningSecret(): Promise<string | null> {
  return (await slackApp())?.signingSecret ?? null;
}

type Linked = { actor: Actor; ai: { id: string; isOwner: boolean }; botToken: string; slackTeam: string };

/** The TrueZehn member behind a Slack user, via the link made in Settings → Notifications. */
export async function resolveSlackUser(teamId: string, slackUserId: string): Promise<Linked | null> {
  if (!/^T[A-Z0-9]{4,20}$/.test(teamId) || !/^[UW][A-Z0-9]{4,20}$/.test(slackUserId)) return null;
  const db = getDb();
  const conns = await db
    .select({ workspaceId: integrationConnections.workspaceId, secrets: integrationConnections.secrets })
    .from(integrationConnections)
    .where(and(eq(integrationConnections.provider, "slack"), eq(integrationConnections.installationId, teamId), eq(integrationConnections.status, "active")))
    .orderBy(desc(integrationConnections.createdAt));
  if (!conns.length) return null;
  const [m] = await db
    .select({ memberId: workspaceMembers.id, workspaceId: workspaceMembers.workspaceId, role: workspaceMembers.role, userId: workspaceMembers.userId, slug: workspaces.slug, instanceRole: user.instanceRole })
    .from(memberIdentityLinks)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, memberIdentityLinks.memberId))
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(memberIdentityLinks.provider, "slack"), eq(memberIdentityLinks.externalLogin, `${teamId}:${slackUserId}`), inArray(memberIdentityLinks.workspaceId, conns.map((c) => c.workspaceId)), eq(workspaceMembers.status, "active")))
    .limit(1);
  if (!m) return null;
  const conn = conns.find((c) => c.workspaceId === m.workspaceId);
  if (!conn?.secrets) return null;
  const botToken = (JSON.parse(decrypt(conn.secrets)) as { botToken: string }).botToken;
  return { actor: { userId: m.userId, memberId: m.memberId, workspaceId: m.workspaceId, workspaceSlug: m.slug, role: m.role }, ai: { id: m.userId, isOwner: m.instanceRole === "owner" }, botToken, slackTeam: teamId };
}

const ephemeral = (text: string) => ({ response_type: "ephemeral", text });

function notLinked(slackUserId: string, origin: string) {
  return ephemeral(
    `Your Slack account isn't linked to TrueZehn yet. In TrueZehn, open *Settings → Notifications → Slack* and paste your member ID: \`${slackUserId}\`. (${origin}/app)`,
  );
}

export type CommandForm = { teamId: string; userId: string; text: string; triggerId: string; responseUrl: string };

/**
 * Handles one slash command. Returns the immediate reply (Slack needs it within 3 seconds) and,
 * for questions, a follow-up job to run after the response.
 */
export async function handleCommand(f: CommandForm, origin: string): Promise<{ reply: Record<string, unknown> | null; later?: () => Promise<void> }> {
  const c = parseCommand(f.text);
  if (c.cmd === "help") return { reply: ephemeral(HELP_TEXT) };
  const who = await resolveSlackUser(f.teamId, f.userId);
  if (!who) return { reply: notLinked(f.userId, origin) };
  const meta = JSON.stringify({ ws: who.actor.workspaceId });

  if (c.cmd === "checkin") {
    if (who.actor.role === "read_only") return { reply: ephemeral("Your role in TrueZehn is read-only, so you can't check in.") };
    const { today } = await actorToday(who.actor);
    const day = await myCheckinDay(who.actor, today);
    const cur = day.current;
    const prefill = cur ? { teamId: cur.teamId, progress: cur.progress, plan: cur.plan, blockers: (cur.blockers ?? []).map((b) => b.text).join("\n") || null, visibility: cur.visibility } : null;
    const r = await slackApi(who.botToken, "views.open", { trigger_id: f.triggerId, view: checkinModal(day.teams.map((t) => ({ id: t.id, name: t.name })), today, prefill, meta) });
    return { reply: r.error ? ephemeral(`Slack didn't open the form (${r.error}). Try again, or check in at ${origin}/w/${who.actor.workspaceSlug}/check-ins`) : null };
  }

  if (c.cmd === "update") {
    const goals = (await visibleGoals(who.actor)).filter((g) => g.mine && !g.archivedAt).slice(0, 100);
    if (!goals.length) return { reply: ephemeral(`You don't own or contribute to any active goals yet. Add one at ${origin}/w/${who.actor.workspaceSlug}/goals`) };
    const pick = c.rest ? goals.find((g) => g.title.toLowerCase().includes(c.rest.toLowerCase()))?.id ?? null : null;
    const r = await slackApi(who.botToken, "views.open", { trigger_id: f.triggerId, view: updateModal(goals.map((g) => ({ id: g.id, name: g.title, status: g.status })), meta, pick) });
    return { reply: r.error ? ephemeral(`Slack didn't open the form (${r.error}). Try again in TrueZehn.`) : null };
  }

  // ask
  const question = c.rest.trim();
  if (question.length < 3) return { reply: ephemeral("Ask a question after `ask`, like `/truezehn ask what did we decide about search?`") };
  if (!isSlackResponseUrl(f.responseUrl)) return { reply: ephemeral("Slack didn't send a reply address. Try again.") };
  return {
    reply: ephemeral(`Looking that up: _${question.replace(/[<>]/g, "").slice(0, 200)}_`),
    later: async () => {
      let message: Record<string, unknown>;
      try {
        const prep = await prepareAsk(who.actor, who.ai, { question, conversationId: null, filters: { from: null, to: null, teamId: null, projectId: null, source: null, actorType: null, types: [] } });
        let sources: { ref: string; title: string; href: string }[] = [];
        let done: { status: string; text: string; refs: string[] } | null = null;
        for await (const ev of answerAskQuestion(who.actor, who.ai, prep)) {
          if (ev.type === "meta") sources = ev.sources;
          else if (ev.type === "done") done = ev;
        }
        message = answerMessage(question, done ?? { status: "insufficient", text: "No answer came back. Try again in TrueZehn.", refs: [] }, sources, origin);
      } catch (e) {
        message = { response_type: "ephemeral", replace_original: true, text: e instanceof ServiceError ? e.message : "Zehn couldn't answer just now. Try again in TrueZehn." };
      }
      await fetch(f.responseUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(message), signal: AbortSignal.timeout(10_000) }).catch(() => null);
    },
  };
}

type ViewSubmission = { type: string; team?: { id?: string }; user?: { id?: string; team_id?: string }; view?: { callback_id?: string; private_metadata?: string; state?: { values?: Record<string, Record<string, { value?: string | null; selected_option?: { value: string } | null }>> } } };

/**
 * Modal submissions. Returns Slack's response: nothing (closes the modal), or field errors that
 * Slack shows next to the inputs.
 */
export async function handleInteraction(p: ViewSubmission): Promise<Record<string, unknown> | null> {
  if (p.type !== "view_submission" || !p.view) return null;
  const teamId = p.team?.id ?? p.user?.team_id ?? "";
  const who = await resolveSlackUser(teamId, p.user?.id ?? "");
  const fail = (block: string, msg: string) => ({ response_action: "errors", errors: { [block]: msg.slice(0, 150) } });
  if (!who) return fail(p.view.callback_id === "tz_update" ? "goal" : "progress", "Link your Slack account in TrueZehn → Settings → Notifications first.");
  // The workspace in the modal must still be the one this Slack user is linked to.
  try {
    const meta = JSON.parse(p.view.private_metadata ?? "{}") as { ws?: string };
    if (meta.ws !== who.actor.workspaceId) return fail("progress", "This form is out of date. Run /truezehn again.");
  } catch {
    return fail("progress", "This form is out of date. Run /truezehn again.");
  }
  const values = p.view.state?.values ?? {};
  try {
    if (p.view.callback_id === "tz_checkin") {
      const parsed = parseCheckinSubmission(values);
      if (!parsed.ok) return { response_action: "errors", errors: parsed.errors };
      const { today } = await actorToday(who.actor);
      const day = await myCheckinDay(who.actor, today);
      const cur = day.current;
      // Fields the modal doesn't show are kept as they were.
      await saveCheckin(
        who.actor,
        {
          date: today,
          teamId: parsed.value.teamId,
          progress: parsed.value.progress,
          plan: parsed.value.plan,
          blockers: parsed.value.blockers.map((text) => ({ text, waitingOnMemberId: (cur?.blockers ?? []).find((b) => b.text === text)?.waitingOnMemberId ?? null })),
          learning: cur?.learning ?? null,
          reflection: cur?.reflection ?? null,
          energy: cur?.energy ?? null,
          visibility: parsed.value.visibility,
          followUps: [],
          answers: day.answers,
          attachedIds: day.attached,
        },
        today,
      );
      return null;
    }
    if (p.view.callback_id === "tz_update") {
      const parsed = parseUpdateSubmission(values);
      if (!parsed.ok) return { response_action: "errors", errors: parsed.errors };
      await postUpdate(who.actor, parsed.value.goalId, { body: parsed.value.body, status: parsed.value.status, progress: parsed.value.progress, currentValue: null, confidence: parsed.value.confidence, aiDrafted: false });
      return null;
    }
    return null;
  } catch (e) {
    const block = p.view.callback_id === "tz_update" ? "body" : "progress";
    if (e instanceof ServiceError || e instanceof ForbiddenError) return fail(block, e.message || "You can't do that.");
    console.error("slack submission failed", e);
    return fail(block, "Something went wrong saving this. Try again in TrueZehn.");
  }
}
