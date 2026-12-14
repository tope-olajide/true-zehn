import { v1, json } from "@/server/api/http";

/** GET /api/v1/me: who this key acts as, and what it may do. */
export const GET = v1<object>("activities:read", async ({ auth }) => json({ workspace: auth.actor.workspaceSlug, member_id: auth.actor.memberId, role: auth.actor.role, scopes: auth.scopes }));