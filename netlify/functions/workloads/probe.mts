import { asyncWorkloadFn } from "@netlify/async-workloads";
import type { AsyncWorkloadConfig, AsyncWorkloadEvent } from "@netlify/async-workloads";
import { getStore } from "@netlify/blobs";
import { contextStoreName, getDeployContext } from "../../../src/server/platform/context";

type ProbeEventData = { probeId: string; sentAt: string; context: string };

/**
 * Task 2 probe: proves immediate and delayed events run, and that an event sent from
 * another deploy context is dropped instead of acting on this context's data.
 */
export default asyncWorkloadFn(async (event: AsyncWorkloadEvent) => {
  const data = event.eventData as ProbeEventData | undefined;
  const myContext = getDeployContext();
  const store = getStore({ name: contextStoreName("probe-awl"), consistency: "strong" });
  if (!data?.probeId) return;

  if (data.context !== myContext) {
    // Cost firewall rule 7: ignore events from other deploy contexts.
    await getStore({ name: "shared-probe-awl-dropped", consistency: "strong" }).setJSON(
      `${data.probeId}-${myContext}`,
      { droppedAt: new Date().toISOString(), eventContext: data.context, myContext },
    );
    return;
  }

  await store.setJSON(data.probeId, {
    ranAt: new Date().toISOString(),
    sentAt: data.sentAt,
    eventName: event.eventName,
    attempt: event.attempt,
    context: myContext,
  });
});

export const asyncWorkloadConfig: AsyncWorkloadConfig = {
  events: ["truezehn.probe", "truezehn.probe.delayed"],
};
