import { timingSafeEqual } from "node:crypto";
import { probeAi, probeBlobs, probeDatabase, probeEnvironment, runAllProbes } from "@/server/platform/probes";

// Task 2 platform probe. Protected by INSTANCE_SETUP_TOKEN. Becomes Admin > Platform Health in Task 4.
function authorized(request: Request): boolean {
  const expected = process.env.INSTANCE_SETUP_TOKEN;
  const given = request.headers.get("x-probe-token") ?? "";
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

const single = { env: async () => probeEnvironment(), db: probeDatabase, blobs: probeBlobs, ai: probeAi } as const;

export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Not found", { status: 404 });
  const params = new URL(request.url).searchParams;
  const only = params.get("only") as keyof typeof single | null;
  if (only && only in single) {
    const result = await single[only]();
    return Response.json({ ok: result.ok, results: [result] });
  }
  const results = await runAllProbes({ ai: params.get("ai") === "1" });
  return Response.json({ ok: results.every((r) => r.ok), results });
}
