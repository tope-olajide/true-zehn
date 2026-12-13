import type { ApiScope } from "../db/schema/agents";

/** The permission each MCP tool needs on the caller's API key (FR-055). Pure, for tests and docs. */
export const TOOL_SCOPES: Record<string, ApiScope> = {
  whoami: "activities:read",
  agent_briefing: "activities:read",
  drift_check: "memory:read",
  list_activity: "activities:read",
  list_goals: "goals:read",
  search_memory: "memory:read",
  log_work: "activities:write",
  post_goal_update: "goals:write",
};

export const toolAllowed = (scopes: readonly string[], tool: string) => Boolean(TOOL_SCOPES[tool]) && scopes.includes(TOOL_SCOPES[tool]);
