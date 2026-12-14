import { asyncWorkloadFn } from "@netlify/async-workloads";
import type { AsyncWorkloadConfig, AsyncWorkloadEvent } from "@netlify/async-workloads";
import { getDeployContext } from "../../src/server/platform/context";
import { backfill, flush, upkeep, type ConnectorEvent } from "../../src/server/connectors/engine";
import { isProvider } from "../../src/server/connectors/registry";

/**
 * Connector background work (Async Workloads) for Jira, Confluence, Asana, Notion and the Task 31
 * providers: history imports, buffered-webhook flushes and daily upkeep (webhook refresh).
 * Retries are safe: every insert is idempotent.
 */
export default asyncWorkloadFn(async (event: AsyncWorkloadEvent) => {
  const data = event.eventData as (ConnectorEvent & { context: string }) | undefined;
  // Cost firewall: never act on another deploy context's data.
  if (!data || data.context !== getDeployContext() || !isProvider(data.provider)) return;
  if (event.eventName === "truezehn.connector.flush") console.log("connector flush", data.provider, await flush(data.provider));
  else if (event.eventName === "truezehn.connector.backfill") console.log("connector backfill", data.provider, await backfill(data));
  else if (event.eventName === "truezehn.connector.upkeep") console.log("connector upkeep", data.provider, await upkeep(data));
});

export const asyncWorkloadConfig: AsyncWorkloadConfig = {
  events: ["truezehn.connector.backfill", "truezehn.connector.flush", "truezehn.connector.upkeep"],
  maxRetries: 3,
};
