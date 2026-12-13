import { AsyncWorkloadsClient, asyncWorkloadFn } from "@netlify/async-workloads";
import type { AsyncWorkloadConfig, AsyncWorkloadEvent } from "@netlify/async-workloads";
import { getDeployContext } from "../../src/server/platform/context";
import { BUILD_SITE_URL } from "../../src/server/platform/build-context.generated";
import { hopTarget } from "../../src/server/schedules/rules";
import { signBody } from "../../src/server/schedules/signing";

type Tick = { context: string; dueAt: number; [k: string]: unknown };

/**
 * Wakes up exactly when a schedule is due (delayed Async Workloads event, no polling), then hands
 * the run to the app over a signed internal call. Long waits hop in bounded steps.
 */
export default asyncWorkloadFn(async (event: AsyncWorkloadEvent) => {
  const data = event.eventData as Tick | undefined;
  if (!data || data.context !== getDeployContext()) return; // cost firewall: own context only
  if (Date.now() < data.dueAt - 30_000) {
    await new AsyncWorkloadsClient().send(event.eventName, { data, delayUntil: hopTarget(data.dueAt, Date.now()) });
    return;
  }
  const body = JSON.stringify({ event: event.eventName, ...data });
  const res = await fetch(`${BUILD_SITE_URL}/api/internal/schedules/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tz-signature": signBody(body) },
    body,
    signal: AbortSignal.timeout(25_000),
  });
  // 5xx retries (Async Workloads backoff); 4xx means the run was rejected on purpose.
  if (res.status >= 500) throw new Error(`schedule run failed: ${res.status}`);
});

export const asyncWorkloadConfig: AsyncWorkloadConfig = { events: ["truezehn.schedule.tick", "truezehn.schedule.nudge", "truezehn.standing.tick"], maxRetries: 4 };
