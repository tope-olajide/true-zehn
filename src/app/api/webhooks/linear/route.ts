import { sendLinearEvent } from "@/server/linear/events";
import { verifyLinearSignature } from "@/server/linear/normalize";
import { bufferLinear, claimLinearFlushSlot, readLinearWebhookSecret } from "@/server/linear/store";

const MAX_BODY = 2 * 1024 * 1024;

/**
 * Linear webhooks (Task 29). No database calls on this path: the signature is checked with the
 * secret from Blobs, the delivery is buffered in Blobs under its delivery ID (redeliveries
 * overwrite), and one delayed Async Workloads flush processes the batch.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("Too large", { status: 413 });
  const secret = await readLinearWebhookSecret();
  if (!secret) return new Response("Not configured", { status: 404 });
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (!verifyLinearSignature(secret, raw, request.headers.get("linear-signature"), payload.webhookTimestamp)) return new Response("Bad signature", { status: 401 });
  const type = String(payload.type ?? "");
  if (type !== "Issue" && type !== "OAuthApp") return Response.json({ ignored: type });
  const delivery = request.headers.get("linear-delivery") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(delivery)) return new Response("Bad delivery", { status: 400 });
  const organizationId = typeof payload.organizationId === "string" ? payload.organizationId : null;
  await bufferLinear(delivery, { organizationId, receivedAt: new Date().toISOString(), payload });
  if (await claimLinearFlushSlot()) await sendLinearEvent("truezehn.linear.flush", {}, "1m");
  return Response.json({ buffered: true }, { status: 202 });
}
