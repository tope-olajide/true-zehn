import type { DeploySucceededEvent } from "@netlify/functions";
import { getStore } from "@netlify/blobs";

/**
 * Records each successful deploy in Blobs (never the database, so it never wakes it).
 * Task 2 probe for the deploySucceeded platform event. From Task 6 it also queues the
 * idempotent demo-template setup job.
 */
const handlers = {
  async deploySucceeded(event: DeploySucceededEvent) {
    const context = event.deploy.context ?? "unknown";
    const store = getStore({ name: `${context}-deploys`.replace(/[/:]/g, "-"), consistency: "strong" });
    await store.setJSON(`deploy-${event.deploy.id}`, {
      id: event.deploy.id,
      context,
      siteName: event.site.name,
      recordedAt: new Date().toISOString(),
    });
    await store.setJSON("latest", { id: event.deploy.id, context, recordedAt: new Date().toISOString() });
  },
};

export default handlers;
