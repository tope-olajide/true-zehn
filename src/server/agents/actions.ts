"use server";

import { createAgentApiKey } from "@/server/api/service";

import { AGENT_SCOPES, type AgentScope } from "@/server/db/schema/agents";
import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { createAgent, createToken, deleteAgent, revokeToken, setAgentActive } from "./service";

export async function createAgentAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const values = { name: str(fd, "name"), description: str(fd, "description"), role: str(fd, "role") };
  if (values.name.length < 2 || values.name.length > 40) return { fieldErrors: { name: "Name it in 2 to 40 characters." }, values };
  if (values.description.length > 200) return { fieldErrors: { description: "Use at most 200 characters." }, values };
  try {
    const actor = await actorFromForm(fd);
    await createAgent(actor, { name: values.name, description: optional(fd, "description"), role: values.role === "read_only" ? "read_only" : "member" });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e, values);
  }
}

export async function createTokenAction(_prev: ActionResult & { token?: string }, fd: FormData): Promise<ActionResult & { token?: string }> {
  if (str(fd, "type") === "api") {
    try {
      const actor = await actorFromForm(fd);
      const token = await createAgentApiKey(actor, str(fd, "agentId"), { name: str(fd, "name"), scopes: fd.getAll("apiScopes").map(String), days: Number(str(fd, "days")) || 90 });
      refreshWorkspace(actor.workspaceSlug);
      return { ok: true, token };
    } catch (e) {
      return toActionError(e);
    }
  }

  const name = str(fd, "name") || "Token";
  const scopes = fd.getAll("scopes").map(String).filter((s): s is AgentScope => (AGENT_SCOPES as readonly string[]).includes(s));
  const days = [7, 30, 90].includes(Number(str(fd, "days"))) ? Number(str(fd, "days")) : 30;
  if (!scopes.length) return { fieldErrors: { scopes: "Choose at least one scope." } };
  if (name.length > 40) return { fieldErrors: { name: "Use at most 40 characters." } };
  try {
    const actor = await actorFromForm(fd);
    const token = await createToken(actor, str(fd, "agentId"), { name, scopes, days });
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, token };
  } catch (e) {
    return toActionError(e);
  }
}

export async function agentOpAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const op = str(fd, "op");
  try {
    const actor = await actorFromForm(fd);
    if (op === "revoke") await revokeToken(actor, str(fd, "tokenId"));
    else if (op === "disable" || op === "enable") await setAgentActive(actor, str(fd, "agentId"), op === "enable");
    else if (op === "delete") await deleteAgent(actor, str(fd, "agentId"));
    else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
