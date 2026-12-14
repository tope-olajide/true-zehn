import { maintenance } from "@/server/schedules/engine";
import { verifyBody } from "@/server/schedules/signing";

/** Internal: maintenance.daily (called by the scheduled function with a signed body). */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyBody(raw, request.headers.get("x-tz-signature"))) return new Response("Not found", { status: 404 });
  return Response.json(await maintenance());
}
