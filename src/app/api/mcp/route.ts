import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authApi } from "@/server/api/service";
import { buildServer } from "@/server/mcp/server";

/**
 * MCP endpoint (Streamable HTTP, stateless JSON). Authenticate with a TrueZehn API key; each tool
 * checks its own scope. Covered by the /api/* rate limit (120 a minute per IP) in netlify.toml.
 */
export async function POST(request: Request) {
  // Any API scope may connect; tools refuse what the key can't do.
  const r = await authApi(request.headers.get("authorization"), null);
  if (!r.ok) return Response.json({ jsonrpc: "2.0", error: { code: -32001, message: r.error }, id: null }, { status: r.status, headers: r.status === 401 ? { "WWW-Authenticate": 'Bearer realm="truezehn"' } : {} });
  const url = new URL(request.url);
  const origin = `${request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")}://${request.headers.get("x-forwarded-host") ?? url.host}`;
  const server = buildServer({ auth: r.auth, origin });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

/** No server-sent stream: a serverless function can't hold one open. */
export function GET() {
  return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
}
