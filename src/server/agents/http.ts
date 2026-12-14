import { AsyncWorkloadsClient } from "@netlify/async-workloads";
import { ZodError } from "zod";
import { getDeployContext } from "@/server/platform/context";
import { hashToken } from "@/server/security/tokens";
import { AgentInputError, touchToken, writeAgentActivity, writeAgentCheckin } from "./ingest";
import { agentActivitySchema, agentCheckinSchema, parseBearer, tokenAllows, type TokenScope } from "./rules";
import { bufferAgentCall, claimAgentFlush, readTokenEntry } from "./store";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Agent endpoint handler. Buffered mode (default) checks the token against the Blobs index,
 * validates, buffers, and schedules a flush: no database call. ?immediate=true writes directly.
 */
export async function handleAgentPost(request: Request, type: "checkin" | "activity"): Promise<Response> {
  const scope: TokenScope = type === "checkin" ? "checkins:write" : "activities:write";
  const token = parseBearer(request.headers.get("authorization"));
  const entry = token ? await readTokenEntry(hashToken(token.slice(5))) : null;
  const allowed = tokenAllows(entry, scope);
  if (!allowed.ok) return json({ error: allowed.error }, allowed.status);
  const raw = await request.text();
  if (raw.length > 64 * 1024) return json({ error: "Body too large (64 KB max)." }, 413);
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ error: "Send JSON." }, 400);
  }
  const parsed = (type === "checkin" ? agentCheckinSchema : agentActivitySchema).safeParse(payload);
  if (!parsed.success) return json({ error: "Invalid payload.", issues: parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`) }, 422);

  if (new URL(request.url).searchParams.get("immediate") === "true") {
    try {
      const result = type === "checkin" ? await writeAgentCheckin(entry!, parsed.data) : await writeAgentActivity(entry!, parsed.data);
      await touchToken(entry!.tokenId);
      return json({ ok: true, mode: "immediate", ...result }, 201);
    } catch (e) {
      if (e instanceof AgentInputError || e instanceof ZodError) return json({ error: e.message }, 422);
      throw e;
    }
  }
  const id = await bufferAgentCall({ type, entry: entry!, payload: parsed.data, receivedAt: new Date().toISOString() });
  if (await claimAgentFlush()) {
    await new AsyncWorkloadsClient().send("truezehn.agent.flush", { data: { context: getDeployContext() }, delayUntil: "30s" });
  }
  return json({ ok: true, mode: "buffered", id, note: "Accepted. It appears in TrueZehn within about a minute." }, 202);
}
