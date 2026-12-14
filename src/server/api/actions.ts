"use server";

import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { applyMapping } from "./rules";
import { createApiKey, createSource, createWebhook, deleteSource, revokeApiKey, webhookOp } from "./service";
import type { SourceMapping } from "@/server/db/schema";

export type ApiState = ActionResult & { message?: string; secret?: string; preview?: string; values?: Record<string, string> };
const SOURCE_FIELDS = ["name", "teamId", "externalId", "title", "kind", "url", "occurredAt", "userEmail", "body", "defaultKind", "kindMap", "sample"];
const sourceValues = (fd: FormData) => Object.fromEntries(SOURCE_FIELDS.map((k) => [k, String(fd.get(k) ?? "")]));
const UUID = /^[0-9a-f-]{36}$/;

function mappingFrom(fd: FormData): Partial<SourceMapping> {
  const kindMap: Record<string, string> = {};
  for (const line of str(fd, "kindMap").split(/\r?\n/)) {
    const [from, to] = line.split("=").map((x) => x?.trim());
    if (from && to) kindMap[from] = to.toLowerCase();
  }
  const m: Partial<SourceMapping> = { externalId: str(fd, "externalId"), title: str(fd, "title") };
  for (const k of ["kind", "url", "body", "occurredAt", "userEmail"] as const) if (str(fd, k)) m[k] = str(fd, k);
  if (Object.keys(kindMap).length) m.kindMap = kindMap;
  const dk = str(fd, "defaultKind");
  if (["shipped", "progress", "decision", "blocker", "plan", "action"].includes(dk)) m.defaultKind = dk as SourceMapping["defaultKind"];
  return m;
}

export async function apiAction(_prev: ApiState, fd: FormData): Promise<ApiState> {
  try {
    const actor = await actorFromForm(fd);
    const op = str(fd, "op");
    let out: ApiState;
    if (op === "key.create") {
      const { token } = await createApiKey(actor, { name: str(fd, "name"), scopes: fd.getAll("scopes").map(String), days: Number(str(fd, "days")) });
      out = { ok: true, secret: token, message: "API key created. Copy it now: it won't be shown again." };
    } else if (op === "key.revoke" && UUID.test(str(fd, "id"))) {
      await revokeApiKey(actor, str(fd, "id"));
      out = { ok: true, message: "Key revoked. It stops working now." };
    } else if (op === "hook.create") {
      const { secret } = await createWebhook(actor, { url: str(fd, "url"), description: str(fd, "description"), events: fd.getAll("events").map(String) });
      out = { ok: true, secret, message: "Webhook added. Copy the signing secret now: it won't be shown again." };
    } else if (op.startsWith("hook.") && UUID.test(str(fd, "id"))) {
      const sub = op.slice(5) as "ping" | "enable" | "disable" | "delete" | "rotate";
      if (!["ping", "enable", "disable", "delete", "rotate"].includes(sub)) return { error: "Unknown action." };
      const message = await webhookOp(actor, str(fd, "id"), sub);
      out = sub === "rotate" ? { ok: true, secret: message.split(": ").pop(), message: "New signing secret. Copy it now." } : { ok: true, message };
    } else if (op === "source.preview") {
      let sample: unknown;
      try {
        sample = JSON.parse(str(fd, "sample"));
      } catch {
        return { error: "The sample isn't valid JSON.", values: sourceValues(fd) };
      }
      const r = applyMapping({ ...mappingFrom(fd), externalId: str(fd, "externalId") || "id", title: str(fd, "title") || "title" } as SourceMapping, sample);
      return r.ok ? { ok: true, values: sourceValues(fd), preview: JSON.stringify({ ...r.value, occurredAt: r.value.occurredAt.toISOString() }, null, 2) } : { error: r.reason, values: sourceValues(fd) };
    } else if (op === "source.create") {
      const { slug } = await createSource(actor, { name: str(fd, "name"), mapping: mappingFrom(fd), teamId: optional(fd, "teamId") });
      out = { ok: true, message: `Source "${slug}" created. Send events to /api/v1/sources/${slug}/events.` };
    } else if (op === "source.delete" && UUID.test(str(fd, "id"))) {
      await deleteSource(actor, str(fd, "id"));
      out = { ok: true, message: "Source deleted. Activity it sent stays." };
    } else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return out;
  } catch (e) {
    return toActionError(e, str(fd, "op").startsWith("source.") ? sourceValues(fd) : undefined);
  }
}
