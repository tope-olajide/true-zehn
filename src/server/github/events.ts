import { AsyncWorkloadsClient } from "@netlify/async-workloads";
import { getDeployContext } from "@/server/platform/context";

/** Schedules background GitHub work through Async Workloads. */
export async function sendGithubEvent(name: "truezehn.github.flush" | "truezehn.github.backfill", data: { connectionId?: string; kind?: "backfill" | "manual" } = {}, delayUntil?: string) {
  const client = new AsyncWorkloadsClient();
  return client.send(name, { data: { ...data, context: getDeployContext() }, ...(delayUntil ? { delayUntil } : {}) });
}
