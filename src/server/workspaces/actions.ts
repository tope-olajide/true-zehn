"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/server/auth/actions";
import { requireUser } from "@/server/auth/session";
import { createWorkspace } from "./service";

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const schema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters.").max(60, "Use at most 60 characters."),
  timezone: z.string().refine(isValidTimeZone, "Choose a valid time zone."),
});

export async function createWorkspaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const values = { name: String(formData.get("name") ?? ""), timezone: String(formData.get("timezone") ?? "UTC") };
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { fieldErrors, values };
  }
  const ws = await createWorkspace({ ...parsed.data, userId: me.id });
  redirect(`/w/${ws.slug}`);
}
