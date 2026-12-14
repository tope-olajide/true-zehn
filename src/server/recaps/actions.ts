"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { periodKinds, type PeriodKind } from "@/server/db/schema/recaps";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { getMemberWorkspace } from "@/server/workspaces/service";
import { actorToday } from "@/server/checkins/service";
import { periodRange } from "./rules";
import { deleteRecap, generateRecap, saveReflection, shareRecap, unshareRecap, type Audience } from "./service";

export type RecapState = ActionResult & { message?: string; token?: string | null };
const UUID = /^[0-9a-f-]{36}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function generateRecapAction(_prev: RecapState, fd: FormData): Promise<RecapState> {
  let href: string;
  try {
    const actor = await actorFromForm(fd);
    const me = await requireUser();
    const ws = await getMemberWorkspace(actor.workspaceSlug, me.id);
    const { today } = await actorToday(actor);
    const kind = (periodKinds as readonly string[]).includes(str(fd, "period")) ? (str(fd, "period") as PeriodKind) : "month";
    const period = periodRange(kind, DATE.test(str(fd, "anchor")) ? str(fd, "anchor") : today, ws?.weekStart ?? 1, kind === "custom" ? { from: str(fd, "from"), to: str(fd, "to") } : undefined);
    const subjectType = (["person", "team", "project", "workspace"] as const).find((t) => t === str(fd, "subjectType")) ?? "person";
    const subjectId = UUID.test(str(fd, "subjectId")) ? str(fd, "subjectId") : null;
    const aud = str(fd, "audience");
    const audience: Audience = aud === "workspace" ? { type: "workspace" } : aud.startsWith("team:") && UUID.test(aud.slice(5)) ? { type: "team", teamId: aud.slice(5) } : { type: "private" };
    const r = await generateRecap(actor, { id: me.id, isOwner: me.instanceRole === "owner" }, {
      kind: str(fd, "kind") === "contribution" ? "contribution" : "recap",
      subjectType,
      subjectId,
      period,
      audience,
      recapId: UUID.test(str(fd, "recapId")) ? str(fd, "recapId") : null,
    });
    refreshWorkspace(actor.workspaceSlug);
    href = `/w/${actor.workspaceSlug}/recaps/${r.id}?m=${encodeURIComponent(r.message)}`;
  } catch (e) {
    if (e instanceof Error && /Custom periods/.test(e.message)) return { fieldErrors: { from: e.message } };
    return toActionError(e);
  }
  redirect(href);
}

export async function recapOpAction(_prev: RecapState, fd: FormData): Promise<RecapState> {
  const id = str(fd, "recapId");
  try {
    const actor = await actorFromForm(fd);
    if (str(fd, "op") === "reflection") {
      await saveReflection(actor, id, str(fd, "reflection"));
      refreshWorkspace(actor.workspaceSlug);
      return { ok: true, message: "Reflection saved" };
    }
    if (str(fd, "op") === "share") {
      const token = await shareRecap(actor, id);
      refreshWorkspace(actor.workspaceSlug);
      return { ok: true, message: "Share link ready", token };
    }
    if (str(fd, "op") === "unshare") {
      await unshareRecap(actor, id);
      refreshWorkspace(actor.workspaceSlug);
      return { ok: true, message: "Link turned off. Anyone opening it now sees nothing.", token: null };
    }
    if (str(fd, "op") === "delete") {
      await deleteRecap(actor, id);
      refreshWorkspace(actor.workspaceSlug);
      redirect(`/w/${actor.workspaceSlug}/recaps`);
    }
    return { error: "Unknown action." };
  } catch (e) {
    return toActionError(e);
  }
}
