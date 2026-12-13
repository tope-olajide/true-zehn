import { asyncWorkloadFn } from "@netlify/async-workloads";
import type { AsyncWorkloadConfig, AsyncWorkloadEvent } from "@netlify/async-workloads";
import { getDeployContext } from "../../src/server/platform/context";
import { flushLinear, linearBackfill } from "../../src/server/linear/sync";

type Data = { context: string; connectionId?: string; kind?: "backfill" | "manual" };

/**
 * Linear background work (Async Workloads): 12-month backfill of completed issues and the buffered
 * webhook flush. Retries are safe because every insert is idempotent.
 */
export default asyncWorkloadFn(async (event: AsyncWorkloadEvent) => {
  const data = event.eventData as Data | undefined;
  // Cost firewall: never act on another deploy context's data.
  if (!data || data.context !== getDeployContext()) return;
  if (event.eventName === "truezehn.linear.flush") {
    console.log("linear flush", await flushLinear());
  } else if (event.eventName === "truezehn.linear.backfill" && data.connectionId) {
    console.log("linear backfill", data.connectionId, await linearBackfill(data.connectionId, data.kind ?? "backfill"));
  }
});

export const asyncWorkloadConfig: AsyncWorkloadConfig = {
  events: ["truezehn.linear.flush", "truezehn.linear.backfill"],
  maxRetries: 3,
};
