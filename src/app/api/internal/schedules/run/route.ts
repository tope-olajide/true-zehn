import { runNudge, runSlot } from "@/server/schedules/engine";
import { runStanding } from "@/server/standing/service";
import { verifyBody } from "@/server/schedules/signing";

/** Internal: runs a due schedule slot. Only the schedule-tick function can call it (signed body). */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyBody(raw, request.headers.get("x-tz-signature"))) return new Response("Not found", { status: 404 });
  const body = JSON.parse(raw) as { event: string; scheduleId?: string; questionId?: string; version?: number; dueAt: number; memberId?: string; date?: string };
  if (body.event === "truezehn.standing.tick" && body.questionId && typeof body.version === "number") {
    return Response.json(await runStanding({ questionId: body.questionId, version: body.version, dueAt: body.dueAt }));
  }
  if (body.event === "truezehn.schedule.tick" && body.scheduleId && typeof body.version === "number") {
    return Response.json(await runSlot({ scheduleId: body.scheduleId, version: body.version, dueAt: body.dueAt }));
  }
  if (body.event === "truezehn.schedule.nudge" && body.memberId && body.date) {
    return Response.json(await runNudge({ memberId: body.memberId, date: body.date }));
  }
  return Response.json({ error: "Unknown event" }, { status: 400 });
}
