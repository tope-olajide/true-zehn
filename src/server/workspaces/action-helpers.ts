import "server-only";
import { revalidatePath } from "next/cache";
import { ForbiddenError } from "@/server/authz/policy";
import { actorFor } from "./context";
import type { Actor } from "./service";

/**
 * Resolves the actor from the form's hidden `workspace` field. The slug is only a lookup key:
 * membership and role come from the database, never from the form.
 */
export async function actorFromForm(formData: FormData): Promise<Actor> {
  const actor = await actorFor(String(formData.get("workspace") ?? ""));
  if (!actor) throw new ForbiddenError("You're not a member of this workspace.");
  return actor;
}

export function str(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

export function optional(formData: FormData, name: string): string | null {
  return str(formData, name) || null;
}

export function refreshWorkspace(slug: string): void {
  revalidatePath(`/w/${slug}`, "layout");
}
