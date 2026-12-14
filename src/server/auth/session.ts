import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from ".";

/**
 * Data access layer for the signed-in user. Reads the session at request time, so callers must sit
 * behind a <Suspense> boundary (Cache Components). Cached per request.
 */
export const getSession = cache(async () => {
  // Read the request first: it marks the render as request-time before any database client is created,
  // so prerendering never tries to connect.
  const h = await headers();
  return getAuth().api.getSession({ headers: h });
});

export type CurrentUser = {
  id: string;
  name: string;
  username: string | null;
  displayUsername: string | null;
  email: string;
  emailIsPlaceholder: boolean;
  instanceRole: string;
  isJudge: boolean;
  image: string | null;
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const s = await getSession();
  if (!s) return null;
  const u = s.user as typeof s.user & Partial<CurrentUser>;
  return {
    id: u.id,
    name: u.name,
    username: u.username ?? null,
    displayUsername: u.displayUsername ?? null,
    email: u.email,
    emailIsPlaceholder: Boolean(u.emailIsPlaceholder),
    instanceRole: u.instanceRole ?? "user",
    isJudge: Boolean(u.isJudge),
    image: u.image ?? null,
  };
}

export async function requireUser(next?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  return user;
}

export async function requireOwner(): Promise<CurrentUser> {
  const user = await requireUser("/admin");
  if (user.instanceRole !== "owner") redirect("/app");
  return user;
}

/** Only same-site relative paths are accepted as post-sign-in destinations. */
export function safeNext(next: string | null | undefined, fallback = "/app"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
