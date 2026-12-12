import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { completeSlackInstall } from "@/server/channels/service";

/** Slack returns here after a workspace admin clicks "Allow" (OAuth v2). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host");
  const origin = host ? `${request.headers.get("x-forwarded-proto") ?? "https"}://${host}` : url.origin;
  const me = await getCurrentUser();
  if (!me) return NextResponse.redirect(new URL(`/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`, origin), 303);
  try {
    const r = await completeSlackInstall({ state: url.searchParams.get("state"), code: url.searchParams.get("code"), origin, userId: me.id });
    return NextResponse.redirect(new URL(r.slug ? `/w/${r.slug}/integrations?slack=${r.result}` : `/app`, origin), 303);
  } catch (e) {
    console.error("slack install failed", e instanceof Error ? e.message : e);
    return NextResponse.redirect(new URL(`/app`, origin), 303);
  }
}
