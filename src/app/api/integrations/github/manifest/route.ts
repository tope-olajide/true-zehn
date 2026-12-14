import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { ServiceError } from "@/server/errors";
import { completeManifest } from "@/server/github/service";

/** GitHub returns here after the owner creates the app from the manifest. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const back = (q: string) => NextResponse.redirect(new URL(`/admin?${q}#integrations`, url.origin), 303);
  const me = await getCurrentUser();
  if (!me || me.instanceRole !== "owner") return NextResponse.redirect(new URL("/sign-in?next=/admin", url.origin), 303);
  const code = url.searchParams.get("code");
  if (!code) return back("github=missing-code");
  try {
    await completeManifest(code, url.searchParams.get("state"), me.id);
    return back("github=created");
  } catch (e) {
    console.error("github manifest failed", e instanceof Error ? e.message : e);
    return back(`github=${e instanceof ServiceError ? "expired" : "failed"}`);
  }
}
