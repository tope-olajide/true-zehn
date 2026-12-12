import { verifyWebhookSignature } from "@/server/github/crypto";
import { sendGithubEvent } from "@/server/github/events";
import { bufferDelivery, claimFlushSlot, readWebhookSecret } from "@/server/github/store";

const HANDLED = new Set(["pull_request", "issues", "release", "installation"]);
const MAX_BODY = 5 * 1024 * 1024;

/**
 * GitHub webhooks. No database calls on this path (cost firewall): the signature is checked with
 * the secret from Blobs, the delivery is buffered in Blobs under its delivery ID (redeliveries
 * overwrite), and one delayed Async Workloads flush processes the batch.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("Too large", { status: 413 });
  const secret = await readWebhookSecret();
  if (!secret) return new Response("Not configured", { status: 404 });
  if (!verifyWebhookSignature(secret, raw, request.headers.get("x-hub-signature-256"))) return new Response("Bad signature", { status: 401 });

  const event = request.headers.get("x-github-event") ?? "";
  const delivery = request.headers.get("x-github-delivery") ?? "";
  if (event === "ping") return Response.json({ ok: true });
  if (!HANDLED.has(event)) return Response.json({ ignored: event });

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const installationId = (payload.installation as { id?: number } | undefined)?.id;
  await bufferDelivery(delivery, { event, installationId: installationId ? String(installationId) : null, receivedAt: new Date().toISOString(), payload });
  // One flush per ~90 seconds batches bursts of deliveries into a single database session.
  if (await claimFlushSlot()) await sendGithubEvent("truezehn.github.flush", {}, "1m");
  return Response.json({ buffered: true }, { status: 202 });
}
