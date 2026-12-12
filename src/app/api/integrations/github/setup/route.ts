import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { ForbiddenError } from "@/server/authz/policy";
import { ServiceError } from "@/server/errors";
import { completeInstall } from "@/server/github/service";

/** GitHub returns here after an admin installs (or updates) the app on an account. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const me = await getCurrentUser();
  if (!me) return NextResponse.redirect(new URL(`/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`, url.origin), 303);
  const installationId = url.searchParams.get("installation_id") ?? "";
  try {
    const slug = await completeInstall(installationId, url.searchParams.get("state"), me.id);
    return NextResponse.redirect(new URL(`/w/${slug}/integrations?github=connected`, url.origin), 303);
  } catch (e) {
    const reason = e instanceof ServiceError ? "state" : e instanceof ForbiddenError ? "forbidden" : "failed";
    console.error("github install failed", e instanceof Error ? e.message : e);
    return NextResponse.redirect(new URL(`/app?github=${reason}`, url.origin), 303);
  }
}
