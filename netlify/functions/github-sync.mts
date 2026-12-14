import { asyncWorkloadFn } from "@netlify/async-workloads";
import type { AsyncWorkloadConfig, AsyncWorkloadEvent } from "@netlify/async-workloads";
import { getDeployContext } from "../../src/server/platform/context";
import { backfill, flushWebhooks } from "../../src/server/github/sync";

type Data = { context: string; connectionId?: string; kind?: "backfill" | "manual" };

/**
 * GitHub background work (Async Workloads): 12-month backfill and buffered-webhook flush. Long
 * runs are fine here, and retries are safe because every insert is idempotent.
 */
export default asyncWorkloadFn(async (event: AsyncWorkloadEvent) => {
  const data = event.eventData as Data | undefined;
  // Cost firewall: never act on another deploy context's data.
  if (!data || data.context !== getDeployContext()) return;
  if (event.eventName === "truezehn.github.flush") {
    const r = await flushWebhooks();
    console.log("github flush", r);
  } else if (event.eventName === "truezehn.github.backfill" && data.connectionId) {
    const r = await backfill(data.connectionId, data.kind ?? "backfill");
    console.log("github backfill", data.connectionId, r);
  }
});

export const asyncWorkloadConfig: AsyncWorkloadConfig = {
  events: ["truezehn.github.flush", "truezehn.github.backfill"],
  maxRetries: 3,
};
