import { z } from "zod";
import { sourceTypes } from "@/server/db/schema/ask";
import { getCurrentUser } from "@/server/auth/session";
import { ServiceError } from "@/server/errors";
import { answerAskQuestion, prepareAsk } from "@/server/ask/service";
import { getMemberWorkspace, toActor } from "@/server/workspaces/service";

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const body = z
  .object({
    workspace: z.string().min(1).max(80),
    question: z.string().trim().min(3).max(1000),
    conversationId: z.uuid().nullable().optional(),
    filters: z
      .object({
        from: DATE.nullable().optional(),
        to: DATE.nullable().optional(),
        teamId: z.uuid().nullable().optional(),
        projectId: z.uuid().nullable().optional(),
        source: z.string().max(40).nullable().optional(),
        actorType: z.enum(["human", "agent"]).nullable().optional(),
        types: z.array(z.enum(sourceTypes)).max(6).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

/**
 * Ask Zehn (FR-049 to FR-051): streams newline-delimited JSON events. First the sources the
 * asker is allowed to see, then answer text as it's written, then the checked result.
 */
export async function POST(request: Request) {
  const me = await getCurrentUser();
  if (!me) return Response.json({ error: "Sign in first." }, { status: 401 });
  let input: z.infer<typeof body>;
  try {
    const parsed = body.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Invalid question." }, { status: 422 });
    input = parsed.data;
  } catch {
    return Response.json({ error: "Send JSON." }, { status: 400 });
  }
  const ws = await getMemberWorkspace(input.workspace, me.id);
  if (!ws) return Response.json({ error: "Not found." }, { status: 404 });
  const actor = toActor(ws, me.id);
  const ai = { id: me.id, isOwner: me.instanceRole === "owner" };
  const f = input.filters ?? {};
  let prep;
  try {
    prep = await prepareAsk(actor, ai, { question: input.question, conversationId: input.conversationId ?? null, filters: { from: f.from ?? null, to: f.to ?? null, teamId: f.teamId ?? null, projectId: f.projectId ?? null, source: f.source ?? null, actorType: f.actorType ?? null, types: f.types ?? [] } });
  } catch (e) {
    if (e instanceof ServiceError) return Response.json({ error: e.message }, { status: 422 });
    throw e;
  }
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const ev of answerAskQuestion(actor, ai, prep)) controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`));
      } catch (e) {
        console.error("ask failed", e instanceof Error ? e.message : e);
        controller.enqueue(encoder.encode(`${JSON.stringify({ type: "error", error: "Something went wrong. Try again." })}\n`));
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
