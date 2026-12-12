import { asyncWorkloadFn } from "@netlify/async-workloads";
import type { AsyncWorkloadConfig, AsyncWorkloadEvent } from "@netlify/async-workloads";
import { deliverNotification, deliverPost } from "../../src/server/channels/deliver";
import { getDeployContext } from "../../src/server/platform/context";

type Retry = { context: string; kind: "delivery" | "post"; id: string };

/**
 * Retries one email, Slack or Teams delivery after its backoff (FR-086). Each attempt records its
 * own outcome and, if needed, queues the next delayed event, so this workload never retries itself.
 */
export default asyncWorkloadFn(async (event: AsyncWorkloadEvent) => {
  const data = event.eventData as Retry | undefined;
  if (!data || data.context !== getDeployContext() || !/^[0-9a-f-]{36}$/.test(data.id)) return; // own context only
  const status = data.kind === "post" ? await deliverPost(data.id) : await deliverNotification(data.id);
  console.log("channel retry", data.kind, status);
});

export const asyncWorkloadConfig: AsyncWorkloadConfig = { events: ["truezehn.channel.retry"], maxRetries: 2 }; // only for crashes (e.g. database briefly unreachable); attempts are idempotent
