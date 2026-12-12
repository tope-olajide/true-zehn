import { asyncWorkloadFn } from "@netlify/async-workloads";
import type { AsyncWorkloadConfig, AsyncWorkloadEvent } from "@netlify/async-workloads";
import { getDeployContext } from "../../src/server/platform/context";
import { flushAgentCalls } from "../../src/server/agents/ingest";

/** Flushes buffered agent check-ins and activity into the database in one session. */
export default asyncWorkloadFn(async (event: AsyncWorkloadEvent) => {
  const data = event.eventData as { context?: string } | undefined;
  if (data?.context !== getDeployContext()) return; // cost firewall: own context only
  console.log("agent flush", await flushAgentCalls());
});

export const asyncWorkloadConfig: AsyncWorkloadConfig = { events: ["truezehn.agent.flush"], maxRetries: 3 };
