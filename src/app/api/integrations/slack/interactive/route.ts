import { verifySlackSignature } from "@/server/slack/rules";
import { handleInteraction, slackSigningSecret } from "@/server/slack/service";

const MAX_BODY = 256 * 1024;

/** Slack interactivity (Task 29): check-in and goal update modal submissions, signature-checked. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("Too large", { status: 413 });
  const secret = await slackSigningSecret();
  if (!secret) return new Response("Not configured", { status: 404 });
  if (!verifySlackSignature(secret, request.headers.get("x-slack-request-timestamp"), raw, request.headers.get("x-slack-signature"))) return new Response("Bad signature", { status: 401 });
  let payload: Parameters<typeof handleInteraction>[0];
  try {
    payload = JSON.parse(new URLSearchParams(raw).get("payload") ?? "") as Parameters<typeof handleInteraction>[0];
  } catch {
    return new Response("Bad payload", { status: 400 });
  }
  const res = await handleInteraction(payload);
  return res ? Response.json(res) : new Response(null, { status: 200 });
}
