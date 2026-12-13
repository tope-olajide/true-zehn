import { asyncWorkloadFn } from "@netlify/async-workloads";
import type { AsyncWorkloadConfig, AsyncWorkloadEvent } from "@netlify/async-workloads";
import { getDeployContext } from "../../src/server/platform/context";
import { deliver } from "../../src/server/api/webhooks";

/** Outbound webhook deliveries (Async Workloads). Retries are booked as delayed events by deliver(). */
export default asyncWorkloadFn(async (event: AsyncWorkloadEvent) => {
  const data = event.eventData as { deliveryId?: string; context?: string } | undefined;
  // Cost firewall: never act on another deploy context's data.
  if (!data?.deliveryId || data.context !== getDeployContext()) return;
  console.log("webhook", data.deliveryId, await deliver(data.deliveryId));
});

export const asyncWorkloadConfig: AsyncWorkloadConfig = { events: ["truezehn.webhook.deliver"], maxRetries: 1 };
