"use server";

import { redirect } from "next/navigation";
import { evidenceTypes, memoryTypes, type EvidenceType, type MemoryType } from "@/server/db/schema/memory";
import { toActionError, type ActionResult } from "@/server/errors";
import { parseTopics } from "@/server/library/rules";
import { actorFromForm, optional, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { addEvidence, createMemory, editMemory, removeEvidence, setArchived } from "./service";
import { TEMPLATES } from "./rules";

export type MemoryState = ActionResult & { message?: string };
const UUID = /^[0-9a-f-]{36}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const uuid = (fd: FormData, n: string) => {
  const v = optional(fd, n);
  return v && UUID.test(v) ? v : null;
};
const date = (fd: FormData, n: string) => {
  const v = str(fd, n);
  return DATE.test(v) ? v : null;
};
const values = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$")).map(([k, v]) => [k, String(v)]));

function common(fd: FormData) {
  const type = str(fd, "type") as MemoryType;
  const t: MemoryType = memoryTypes.includes(type) ? type : "decision";
  const vis = str(fd, "visibility");
  return {
    type: t,
    title: str(fd, "title"),
    fields: Object.fromEntries(TEMPLATES[t].fields.map((f) => [f.key, str(fd, `f_${f.key}`)])),
    teamId: uuid(fd, "teamId"),
    projectId: uuid(fd, "projectId"),
    visibility: (vis === "private" || vis === "workspace" ? vis : "team") as "private" | "team" | "workspace",
    topics: parseTopics(str(fd, "topics")),
    decidedOn: date(fd, "decidedOn"),
    reviewOn: date(fd, "reviewOn"),
    ownerMemberId: uuid(fd, "ownerMemberId"),
  };
}

/** Explicit save: the only way anything becomes a memory. */
export async function createMemoryAction(_prev: MemoryState, fd: FormData): Promise<MemoryState> {
  let href: string;
  try {
    const actor = await actorFromForm(fd);
    const evidence = fd
      .getAll("evidence")
      .map(String)
      .map((e) => e.split(":"))
      .filter(([t, id]) => (evidenceTypes as readonly string[]).includes(t) && UUID.test(id ?? ""))
      .map(([t, id]) => ({ type: t as EvidenceType, refId: id }));
    const [st, sid] = str(fd, "source").split(":");
    const source = (evidenceTypes as readonly string[]).includes(st) && UUID.test(sid ?? "") ? { type: st as EvidenceType, id: sid } : null;
    const { id } = await createMemory(actor, { ...common(fd), evidence, supersedesId: uuid(fd, "supersedesId"), source });
    refreshWorkspace(actor.workspaceSlug);
    href = `/w/${actor.workspaceSlug}/memory/${id}`;
  } catch (e) {
    return toActionError(e, values(fd));
  }
  redirect(href);
}

export async function editMemoryAction(_prev: MemoryState, fd: FormData): Promise<MemoryState> {
  const id = str(fd, "memoryId");
  let href: string;
  try {
    const actor = await actorFromForm(fd);
    await editMemory(actor, id, common(fd));
    refreshWorkspace(actor.workspaceSlug);
    href = `/w/${actor.workspaceSlug}/memory/${id}`;
  } catch (e) {
    return toActionError(e, values(fd));
  }
  redirect(href);
}

export async function memoryOpAction(_prev: MemoryState, fd: FormData): Promise<MemoryState> {
  const id = str(fd, "memoryId");
  const op = str(fd, "op");
  try {
    const actor = await actorFromForm(fd);
    let message = "Saved";
    if (op === "archive" || op === "restore") {
      await setArchived(actor, id, op === "archive");
      message = op === "archive" ? "Archived" : "Restored";
    } else if (op === "evidence.add") {
      const [t, ref] = str(fd, "target").split(":");
      if (!(evidenceTypes as readonly string[]).includes(t) || !UUID.test(ref ?? "")) return { error: "Choose a record." };
      const title = await addEvidence(actor, id, t as EvidenceType, ref, optional(fd, "note"));
      message = `Added “${title}” as evidence`;
    } else if (op === "evidence.remove") {
      const target = str(fd, "target");
      if (!UUID.test(target)) return { error: "Unknown evidence." };
      await removeEvidence(actor, id, target);
      message = "Evidence removed";
    } else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message };
  } catch (e) {
    return toActionError(e);
  }
}
