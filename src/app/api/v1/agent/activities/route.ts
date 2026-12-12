import { handleAgentPost } from "@/server/agents/http";

/** POST agent activity. Authorization: Bearer tzat_… with the activities:write scope. */
export function POST(request: Request) {
  return handleAgentPost(request, "activity");
}
