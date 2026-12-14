import { handleAgentPost } from "@/server/agents/http";

/** POST an agent check-in. Authorization: Bearer tzat_… with the checkins:write scope. */
export function POST(request: Request) {
  return handleAgentPost(request, "checkin");
}
