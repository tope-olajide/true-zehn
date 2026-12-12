import { ForbiddenError } from "@/server/authz/policy";

/** An error whose message is safe to show to the person who caused it. */
export class ServiceError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export type ActionResult = { ok?: boolean; error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string> };

/** Maps expected errors to form state; anything else is logged and reported generically. */
export function toActionError(e: unknown, values?: Record<string, string>): ActionResult {
  if (e instanceof ServiceError) return e.field ? { fieldErrors: { [e.field]: e.message }, values } : { error: e.message, values };
  if (e instanceof ForbiddenError) return { error: e.message, values };
  // Next.js navigation (redirect, notFound) must propagate.
  if (e && typeof e === "object" && "digest" in e) throw e;
  console.error("action failed", e);
  return { error: "Something went wrong. Please try again.", values };
}

export function zodFieldErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}
