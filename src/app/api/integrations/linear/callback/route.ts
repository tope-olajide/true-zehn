import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { completeLinearInstall } from "@/server/linear/service";

/** Linear OAuth callback (Task 29): the signed state binds the connection to the admin who started it. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const origin = `${proto}://${host}`;
  const me = await getCurrentUser();
  if (!me) return NextResponse.redirect(`${origin}/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`);
  const r = await completeLinearInstall({ state: url.searchParams.get("state"), code: url.searchParams.get("code"), origin, userId: me.id });
  return NextResponse.redirect(r.slug ? `${origin}/w/${r.slug}/integrations?linear=${r.result}` : `${origin}/app`);
}
