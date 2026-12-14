import "server-only";
import { ForbiddenError } from "@/server/authz/policy";
import type { ApiScope } from "@/server/db/schema/agents";
import { ServiceError } from "@/server/errors";
import { authApi, type ApiAuth } from "./service";

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Wraps a v1 handler: auth with the needed scope, JSON body parsing with a size cap, and errors as JSON. */
export function v1<C>(scope: ApiScope, handler: (ctx: { auth: ApiAuth; request: Request; body: unknown; params: C }) => Promise<Response>, { maxBody = 64 * 1024 } = {}) {
  return async (request: Request, route: { params: Promise<C> }) => {
    const r = await authApi(request.headers.get("authorization"), scope);
    if (!r.ok) return json({ error: r.error }, r.status);
    let body: unknown = null;
    if (request.method !== "GET") {
      const raw = await request.text();
      if (raw.length > maxBody) return json({ error: `Body too large (${Math.round(maxBody / 1024)} KB max).` }, 413);
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        return json({ error: "Send JSON." }, 400);
      }
    }
    try {
      return await handler({ auth: r.auth, request, body, params: await route.params });
    } catch (e) {
      if (e instanceof ForbiddenError) return json({ error: e.message || "Not allowed." }, 403);
      if (e instanceof ServiceError) return json({ error: e.message, field: e.field ?? undefined }, 422);
      console.error("api v1 error", e);
      return json({ error: "Something went wrong." }, 500);
    }
  };
}
