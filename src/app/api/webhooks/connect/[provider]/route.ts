import { sendConnectorEvent } from "@/server/connectors/engine";
import { isProvider, PROVIDERS } from "@/server/connectors/registry";
import { acceptHandshake, appWebhookSecret, bufferEvent, claimFlush, connectionSecret } from "@/server/connectors/store";

const MAX_BODY = 2 * 1024 * 1024;

/**
 * Webhooks for the generic connectors (Jira, Asana, Notion, …). No database calls on this path:
 * each provider's signature (or handshake) is checked with secrets from Blobs, deliveries are
 * buffered in Blobs, and one delayed Async Workloads flush per provider processes the batch.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/webhooks/connect/[provider]">) {
  const { provider } = await ctx.params;
  if (!isProvider(provider)) return new Response("Not found", { status: 404 });
  const def = PROVIDERS[provider];
  if (!def.webhook) return new Response("Not found", { status: 404 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("Too large", { status: 413 });
  const check = await def.webhook.verify(raw, request.headers, new URL(request.url), {
    appSecret: def.app ? await appWebhookSecret(def.app) : null,
    connectionSecret,
    // Asana handshakes must be expected (TrueZehn is creating that webhook); Notion's comes from the owner's setup.
    saveHandshake: (key, value) => acceptHandshake(key, value, provider !== "notion"),
  });
  if (check.kind === "reject") return new Response(check.reason, { status: check.status });
  if (check.kind === "handshake") return check.respond;
  await bufferEvent(provider, check.deliveryId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80).padEnd(8, "0"), { accountId: check.accountId, receivedAt: new Date().toISOString(), payload: check.payload });
  if (await claimFlush(provider)) await sendConnectorEvent("truezehn.connector.flush", { provider }, "1m");
  return Response.json({ buffered: true }, { status: 202 });
}
