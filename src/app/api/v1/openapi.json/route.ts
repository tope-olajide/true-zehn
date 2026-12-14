import { API_SCOPES } from "@/server/db/schema/agents";
import { WEBHOOK_EVENTS } from "@/server/db/schema/api";

const bearer = [{ apiKey: [] }];
const err = { description: "Error", content: { "application/json": { schema: { type: "object", properties: { error: { type: "string" } } } } } };
const op = (summary: string, scope: string, extra: Record<string, unknown> = {}) => ({ summary: `${summary} (scope: ${scope})`, security: bearer, responses: { "200": { description: "OK" }, "401": err, "403": err, "422": err }, ...extra });
const jsonBody = (properties: Record<string, unknown>, required: string[]) => ({ required: true, content: { "application/json": { schema: { type: "object", properties, required, additionalProperties: false } } } });

/** OpenAPI 3.1 description of the public API (static, no database). */
export function GET() {
  const spec = {
    openapi: "3.1.0",
    info: { title: "TrueZehn API", version: "1.0.0", description: `Keys act as the person who made them. Scopes: ${API_SCOPES.join(", ")}. Webhook events: ${WEBHOOK_EVENTS.join(", ")}; each is signed with TrueZehn-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">.` },
    components: { securitySchemes: { apiKey: { type: "http", scheme: "bearer", description: "tzak_… key from Settings → API and webhooks" } } },
    paths: {
      "/api/v1/me": { get: op("Who the key acts as", "activities:read") },
      "/api/v1/activities": {
        get: op("List activity you can see", "activities:read", { parameters: ["since", "kind", "limit", "cursor"].map((name) => ({ name, in: "query", required: false, schema: { type: "string" } })) }),
        post: op("Log work", "activities:write", {
          parameters: [{ name: "Idempotency-Key", in: "header", required: false, schema: { type: "string" }, description: "Retries with the same key insert once." }],
          requestBody: jsonBody({ kind: { enum: ["shipped", "progress", "decision", "blocker", "plan", "action"] }, title: { type: "string", maxLength: 160 }, body: { type: "string" }, url: { type: "string", format: "uri" }, visibility: { enum: ["private", "workspace"] } }, ["kind", "title"]),
        }),
      },
      "/api/v1/goals": { get: op("List goals you can see", "goals:read") },
      "/api/v1/goals/{id}/updates": {
        post: op("Post a goal update", "goals:write", {
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: jsonBody({ body: { type: "string" }, status: { enum: ["not_started", "on_track", "at_risk", "off_track", "done"] }, progress: { type: "number" }, current_value: { type: "number" }, confidence: { type: "integer", minimum: 1, maximum: 10 } }, ["body", "status"]),
        }),
      },
      "/api/v1/memory": { get: op("Search Memory you can see", "memory:read", { parameters: [{ name: "q", in: "query", schema: { type: "string" } }] }) },
      "/api/v1/sources/{slug}/events": { post: op("Send events to a custom source (one object or an array of up to 100)", "sources:write", { parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }] }) },
    },
  };
  return Response.json(spec, { headers: { "Cache-Control": "public, max-age=3600" } });
}
