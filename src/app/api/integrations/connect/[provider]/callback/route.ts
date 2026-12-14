import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { isProvider } from "@/server/connectors/registry";
import { completeConnect } from "@/server/connectors/service";

/** OAuth callback for the generic connectors; the signed state binds it to the admin who started it. */
export async function GET(request: Request, ctx: RouteContext<"/api/integrations/connect/[provider]/callback">) {
  const { provider } = await ctx.params;
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const origin = `${proto}://${host}`;
  if (!isProvider(provider)) return NextResponse.redirect(`${origin}/app`);
  const me = await getCurrentUser();
  if (!me) return NextResponse.redirect(`${origin}/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`);
  const r = await completeConnect({ provider, state: url.searchParams.get("state"), code: url.searchParams.get("code"), origin, userId: me.id });
  return NextResponse.redirect(r.slug ? `${origin}/w/${r.slug}/integrations?${r.provider}=${r.result}#${r.provider}` : `${origin}/app`);
}
