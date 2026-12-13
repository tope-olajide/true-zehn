/**
 * Outbound webhooks (Task 32), function-safe: queue a signed delivery per subscribed endpoint, send
 * it from Async Workloads, retry at 1, 5 and 30 minutes, and switch an endpoint off after 10
 * failures in a row. Payloads are frozen at queue time, so a retry sends the same bytes and the
 * same TrueZehn-Delivery id (receivers dedupe on it).
 */
import { AsyncWorkloadsClient } from "@netlify/async-workloads";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../db";
import { webhookDeliveries, webhookEndpoints, workspaces, type WebhookEvent } from "../db/schema";
import { decrypt } from "../github/crypto";
import { postSafe } from "../library/fetch-safe";
import { getDeployContext } from "../platform/context";
import { signWebhook } from "./rules";

export const RETRY_MINUTES = [1, 5, 30];
export const DISABLE_AFTER = 10;

async function send(deliveryId: string, delayMinutes = 0) {
  await new AsyncWorkloadsClient()
    .send("truezehn.webhook.deliver", { data: { deliveryId, context: getDeployContext() }, ...(delayMinutes ? { delayUntil: `${delayMinutes}m` } : {}) })
    .catch((e) => console.error("webhook queue failed", e instanceof Error ? e.message : e));
}

/**
 * Queues an event for every active endpoint in the workspace that subscribed to it. Callers pass
 * only workspace-visible data. Never throws: a webhook problem must not break the action itself.
 */
export async function emitEvent(workspaceId: string, event: WebhookEvent, data: Record<string, unknown>): Promise<number> {
  try {
    const db = getDb();
    const endpoints = await db
      .select({ id: webhookEndpoints.id })
      .from(webhookEndpoints)
      .where(and(eq(webhookEndpoints.workspaceId, workspaceId), eq(webhookEndpoints.status, "active"), sql`${webhookEndpoints.events} @> ${JSON.stringify([event])}::jsonb`));
    if (!endpoints.length) return 0;
    const [ws] = await db.select({ slug: workspaces.slug }).from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
    for (const e of endpoints) {
      const id = crypto.randomUUID();
      const payload = JSON.stringify({ id, type: event, created_at: new Date().toISOString(), workspace: ws?.slug ?? null, data });
      await db.insert(webhookDeliveries).values({ id, endpointId: e.id, event, payload });
      await send(id);
    }
    return endpoints.length;
  } catch (e) {
    console.error("webhook emit failed", e instanceof Error ? e.message : e);
    return 0;
  }
}

export async function queuePing(endpointId: string, workspaceSlug: string): Promise<string> {
  const id = crypto.randomUUID();
  const payload = JSON.stringify({ id, type: "ping", created_at: new Date().toISOString(), workspace: workspaceSlug, data: { message: "TrueZehn webhooks are working." } });
  await getDb().insert(webhookDeliveries).values({ id, endpointId, event: "ping", payload });
  await deliver(id);
  return id;
}

/** One attempt. 2xx is success; anything else retries (1, 5, 30 minutes), then fails for good. */
export async function deliver(deliveryId: string): Promise<"sent" | "retry" | "failed" | "skipped"> {
  const db = getDb();
  const [row] = await db
    .select({ d: webhookDeliveries, url: webhookEndpoints.url, secret: webhookEndpoints.secret, status: webhookEndpoints.status, failures: webhookEndpoints.failures })
    .from(webhookDeliveries)
    .innerJoin(webhookEndpoints, eq(webhookEndpoints.id, webhookDeliveries.endpointId))
    .where(eq(webhookDeliveries.id, deliveryId))
    .limit(1);
  if (!row || row.d.status !== "queued" || (row.status !== "active" && row.d.event !== "ping")) return "skipped";
  const attempt = row.d.attempts + 1;
  let status = 0;
  let error: string | null = null;
  try {
    const r = await postSafe(row.url, row.d.payload, { "TrueZehn-Signature": signWebhook(decrypt(row.secret), row.d.payload), "TrueZehn-Event": row.d.event, "TrueZehn-Delivery": row.d.id });
    status = r.status;
    if (status < 200 || status >= 300) error = `HTTP ${status}${r.text ? `: ${r.text.slice(0, 120)}` : ""}`;
  } catch (e) {
    error = (e instanceof Error ? e.message : String(e)).slice(0, 200);
  }
  if (!error) {
    // Conditional on still being queued: two racing attempts can't both mark it sent.
    await db.update(webhookDeliveries).set({ status: "sent", attempts: attempt, responseStatus: status, lastError: null, sentAt: new Date() }).where(and(eq(webhookDeliveries.id, row.d.id), eq(webhookDeliveries.status, "queued")));
    await db.update(webhookEndpoints).set({ failures: 0, lastError: null, lastSuccessAt: new Date() }).where(eq(webhookEndpoints.id, row.d.endpointId));
    return "sent";
  }
  const final = attempt > RETRY_MINUTES.length || row.d.event === "ping";
  await db.update(webhookDeliveries).set({ status: final ? "failed" : "queued", attempts: attempt, responseStatus: status || null, lastError: error }).where(and(eq(webhookDeliveries.id, row.d.id), eq(webhookDeliveries.status, "queued")));
  if (final) {
    const failures = row.failures + 1;
    await db.update(webhookEndpoints).set({ failures, lastError: error, ...(failures >= DISABLE_AFTER ? { status: "disabled" as const } : {}) }).where(eq(webhookEndpoints.id, row.d.endpointId));
    return "failed";
  }
  await send(row.d.id, RETRY_MINUTES[attempt - 1]);
  return "retry";
}
