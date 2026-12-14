/**
 * Governance table map (Task 34, FR-073), function-safe and pure: reads the Drizzle schema to find
 * every table holding workspace data, how it links to the workspace, and which columns are
 * secrets. Export and the deletion check use this, so a new table is covered automatically, and a
 * unit test fails if a table is neither covered nor explicitly excluded.
 */
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import * as schema from "../db/schema";

export type TablePlan =
  | { name: string; table: PgTable; how: "direct" | "root" }
  | { name: string; table: PgTable; how: "parent"; column: string; parent: string; parentColumn: string };

/** Instance-level and sign-in tables: not workspace data (they're per person or per instance). */
export const EXCLUDED: Record<string, string> = {
  user: "Accounts are per person and can belong to several workspaces; profile names appear in exported rows.",
  session: "Sign-in sessions (secrets).",
  account: "Password hashes (secrets).",
  verification: "Short-lived sign-in codes.",
  two_factor: "Two-factor secrets.",
  login_attempts: "Sign-in throttling, keyed by username.",
  instance_settings: "Instance owner settings.",
  integration_apps: "Instance-wide app credentials (secrets).",
  email_codes: "Short-lived email verification codes.",
  push_subscriptions: "Per-device browser push keys (secrets).",
  ai_usage: "Instance cost ledger; per-workspace totals are in Admin.",
  platform_probes: "Instance health checks.",
  password_reset_links: "One-time reset links (secrets), issued by the instance owner.",
};

/** Columns never exported (secrets, hashes, encrypted destinations). */
export const SECRET_COLUMNS = new Set(["secret", "secrets", "token_hash", "backup_codes", "password", "target", "code_hash", "token"]);

export function allTables(): { name: string; table: PgTable }[] {
  return (Object.values(schema) as unknown[])
    .filter((v): v is PgTable => v instanceof PgTable)
    .map((table) => ({ name: getTableConfig(table).name, table }));
}

/** Every workspace table, direct (has workspace_id) or through a parent that has one. */
export function workspaceTables(): { plans: TablePlan[]; uncovered: string[] } {
  const tables = allTables();
  const direct = new Set(tables.filter((t) => getTableConfig(t.table).columns.some((c) => c.name === "workspace_id")).map((t) => t.name));
  const plans: TablePlan[] = [];
  const uncovered: string[] = [];
  for (const t of tables) {
    if (t.name === "workspaces") {
      plans.push({ name: t.name, table: t.table, how: "root" });
      continue;
    }
    if (direct.has(t.name)) {
      plans.push({ name: t.name, table: t.table, how: "direct" });
      continue;
    }
    if (EXCLUDED[t.name]) continue;
    const fk = getTableConfig(t.table).foreignKeys.map((f) => f.reference()).find((r) => direct.has(getTableConfig(r.foreignTable).name));
    if (fk) plans.push({ name: t.name, table: t.table, how: "parent", column: fk.columns[0].name, parent: getTableConfig(fk.foreignTable).name, parentColumn: fk.foreignColumns[0].name });
    else uncovered.push(t.name);
  }
  return { plans, uncovered };
}

/**
 * Tables whose rows would survive deleting a workspace: a direct table without an ON DELETE
 * CASCADE path to workspaces (or to a parent that cascades). Empty means deletion is complete.
 */
export function deletionGaps(): string[] {
  const gaps: string[] = [];
  for (const t of allTables()) {
    const cfg = getTableConfig(t.table);
    if (EXCLUDED[t.name] || t.name === "workspaces") continue;
    const refs = cfg.foreignKeys.map((f) => ({ ref: f.reference(), onDelete: f.onDelete }));
    const toWorkspace = refs.some((r) => getTableConfig(r.ref.foreignTable).name === "workspaces" && r.onDelete === "cascade");
    const viaParent = refs.some((r) => r.onDelete === "cascade" && getTableConfig(r.ref.foreignTable).name !== "user");
    if (!toWorkspace && !viaParent) gaps.push(t.name);
  }
  return gaps;
}

export function redact(row: Record<string, unknown>, table: PgTable): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const cols = getTableConfig(table).columns;
  for (const c of cols) {
    const key = Object.keys(table).find((k) => (table as unknown as Record<string, { name?: string }>)[k]?.name === c.name) ?? c.name;
    if (SECRET_COLUMNS.has(c.name)) continue;
    out[c.name] = row[key];
  }
  return out;
}
