import type { Config } from "@netlify/functions";
import { BUILD_SITE_URL } from "../../src/server/platform/build-context.generated";
import { signBody } from "../../src/server/schedules/signing";

/**
 * maintenance.daily: once a day, reconcile schedules (requeue anything missed, create missing
 * routines) and trim old notifications and run history. The only timer in TrueZehn.
 */
const maintenanceDaily = async () => {
  const body = JSON.stringify({ event: "truezehn.maintenance.daily", at: Date.now() });
  const res = await fetch(`${BUILD_SITE_URL}/api/internal/maintenance`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tz-signature": signBody(body) },
    body,
    signal: AbortSignal.timeout(25_000),
  });
  console.log("maintenance", res.status, await res.text());
};

export default maintenanceDaily;
export const config: Config = { schedule: "@daily" };
