import { AsyncWorkloadsClient } from "@netlify/async-workloads";
import { getDeployContext } from "../platform/context";

/** Schedules background Linear work through Async Workloads (same pattern as GitHub). */
export async function sendLinearEvent(name: "truezehn.linear.flush" | "truezehn.linear.backfill", data: { connectionId?: string; kind?: "backfill" | "manual" } = {}, delayUntil?: string) {
  const client = new AsyncWorkloadsClient();
  return client.send(name, { data: { ...data, context: getDeployContext() }, ...(delayUntil ? { delayUntil } : {}) });
}
