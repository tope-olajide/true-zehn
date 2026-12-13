import { after } from "next/server";
import { verifySlackSignature } from "@/server/slack/rules";
import { handleCommand, slackSigningSecret } from "@/server/slack/service";

const MAX_BODY = 16 * 1024;

function originOf(request: Request): string {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  const proto = request.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * /truezehn slash command (Task 29). Verifies Slack's signature over the raw body, answers within
 * Slack's 3 seconds, and runs questions after the response (the answer replaces "Looking that up").
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("Too large", { status: 413 });
  const secret = await slackSigningSecret();
  if (!secret) return new Response("Not configured", { status: 404 });
  if (!verifySlackSignature(secret, request.headers.get("x-slack-request-timestamp"), raw, request.headers.get("x-slack-signature"))) return new Response("Bad signature", { status: 401 });
  const f = new URLSearchParams(raw);
  const result = await handleCommand(
    { teamId: f.get("team_id") ?? "", userId: f.get("user_id") ?? "", text: f.get("text") ?? "", triggerId: f.get("trigger_id") ?? "", responseUrl: f.get("response_url") ?? "" },
    originOf(request),
  );
  if (result.later) after(result.later);
  return result.reply ? Response.json(result.reply) : new Response(null, { status: 200 });
}
