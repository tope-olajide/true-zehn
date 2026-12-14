import { timingSafeEqual } from "node:crypto";
import { AsyncWorkloadsClient } from "@netlify/async-workloads";
import { getStore } from "@netlify/blobs";
import { contextStoreName, getDeployContext } from "@/server/platform/context";

function authorized(request: Request): boolean {
  const expected = process.env.INSTANCE_SETUP_TOKEN;
  const given = request.headers.get("x-probe-token") ?? "";
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** POST ?delay=2m sends an event (optionally delayed). GET ?id=... reads the result. */
export async function POST(request: Request) {
  if (!authorized(request)) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const delay = url.searchParams.get("delay");
  const probeId = crypto.randomUUID();
  const context = url.searchParams.get("asContext") ?? getDeployContext();
  const client = new AsyncWorkloadsClient();
  const result = await client.send(delay ? "truezehn.probe.delayed" : "truezehn.probe", {
    data: { probeId, sentAt: new Date().toISOString(), context },
    ...(delay ? { delayUntil: delay } : {}),
  });
  return Response.json({ probeId, delay, context, result });
}

export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Not found", { status: 404 });
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "id required" }, { status: 400 });
  // Same access pattern as the working blobs probe (eventual store, bounded wait).
  const store = getStore(contextStoreName("probe-awl"));
  const found = await Promise.race([
    store.get(id, { type: "json" }),
    new Promise((resolve) => setTimeout(() => resolve("timeout"), 10_000)),
  ]);
  const dropped = await Promise.race([
    getStore("shared-probe-awl-dropped").list({ prefix: id }),
    new Promise((resolve) => setTimeout(() => resolve("timeout"), 10_000)),
  ]);
  return Response.json({ id, context: getDeployContext(), found, dropped });
}
