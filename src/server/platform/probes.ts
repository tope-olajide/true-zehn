import { getStore } from "@netlify/blobs";
import { sql } from "drizzle-orm";
import { getDb, getRawDb } from "@/server/db";
import { platformProbes } from "@/server/db/schema";
import { contextStoreName, getDeployContext } from "./context";

export type ProbeResult = {
  name: string;
  ok: boolean;
  ms: number;
  detail?: unknown;
  error?: string;
};

function describeError(e: unknown): string {
  const parts: string[] = [];
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 4; depth++) {
    if (cur instanceof Error) {
      const code = (cur as { code?: string }).code;
      parts.push(`${cur.name}${code ? ` [${code}]` : ""}: ${cur.message.slice(0, 300)}`);
      cur = (cur as { cause?: unknown }).cause;
    } else {
      parts.push(String(cur));
      break;
    }
  }
  return parts.join(" <- caused by ");
}

function withTimeout<T>(label: string, p: Promise<T>, ms = 15_000): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms)),
  ]);
}

async function timed(name: string, fn: () => Promise<unknown>): Promise<ProbeResult> {
  const start = performance.now();
  try {
    const detail = await fn();
    return { name, ok: true, ms: Math.round(performance.now() - start), detail };
  } catch (e) {
    return { name, ok: false, ms: Math.round(performance.now() - start), error: describeError(e) };
  }
}

export function probeEnvironment(): ProbeResult {
  const names = Object.keys(process.env);
  const present = (k: string) => names.includes(k);
  return {
    name: "environment",
    ok: true,
    ms: 0,
    detail: {
      context: getDeployContext(),
      CONTEXT: process.env.CONTEXT ?? null,
      NETLIFY_DEV: process.env.NETLIFY_DEV ?? null,
      node: process.version,
      // Names only, never values.
      has: Object.fromEntries(
        [
          "NETLIFY_DB_URL",
          "NETLIFY_DB_DRIVER",
          "ANTHROPIC_API_KEY",
          "ANTHROPIC_BASE_URL",
          "NETLIFY_AI_GATEWAY_KEY",
          "BETTER_AUTH_SECRET",
          "INSTANCE_SETUP_TOKEN",
          "TRUEZEHN_ENCRYPTION_KEY",
          "AWL_API_KEY",
          "NETLIFY_BLOBS_CONTEXT",
          "SITE_ID",
          "DEPLOY_ID",
        ].map((k) => [k, present(k)]),
      ),
    },
  };
}

export function probeDatabase() {
  return timed("database", async () => {
    const db = getDb();
    const rawDb = getRawDb();
    const marker = `probe ${crypto.randomUUID()} indexing strategy`;
    const [row] = await db
      .insert(platformProbes)
      .values({ kind: "db", note: marker, value: 1 })
      .returning({ id: platformProbes.id });

    // Full-text search through the generated tsvector column and GIN index.
    const fts = await rawDb.sql<{ id: string }>`
      SELECT id FROM platform_probes WHERE search @@ plainto_tsquery('english', 'indexing strategy') LIMIT 5`;

    // Extension availability (read-only; never CREATE EXTENSION out of band).
    const ext = await rawDb.sql<{ name: string }>`
      SELECT name FROM pg_available_extensions WHERE name IN ('pg_trgm', 'unaccent')`;

    // Transaction: commit one row, roll back another.
    const client = await rawDb.pool.connect();
    let rolledBackVisible = true;
    let committedVisible = false;
    const committedNote = `tx-commit ${crypto.randomUUID()}`;
    const rolledNote = `tx-rollback ${crypto.randomUUID()}`;
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO platform_probes (kind, note) VALUES ('tx', $1)", [committedNote]);
      await client.query("COMMIT");
      await client.query("BEGIN");
      await client.query("INSERT INTO platform_probes (kind, note) VALUES ('tx', $1)", [rolledNote]);
      await client.query("ROLLBACK");
      committedVisible =
        (await client.query("SELECT 1 FROM platform_probes WHERE note = $1", [committedNote])).rowCount === 1;
      rolledBackVisible =
        (await client.query("SELECT 1 FROM platform_probes WHERE note = $1", [rolledNote])).rowCount === 1;
    } finally {
      client.release();
    }

    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(platformProbes);
    const ok = fts.length > 0 && committedVisible && !rolledBackVisible;
    if (!ok) throw new Error(`database probe failed: fts=${fts.length} commit=${committedVisible} rollback=${rolledBackVisible}`);
    return {
      insertedId: row.id,
      ftsMatches: fts.length,
      extensionsAvailable: ext.map((e) => e.name),
      transaction: { committedVisible, rolledBackVisible },
      probeRows: count,
      driver: rawDb.driver,
    };
  });
}

export function probeBlobs() {
  return timed("blobs", async () => {
    const steps: Record<string, string> = {};
    const name = contextStoreName("probe");
    const key = `k-${crypto.randomUUID()}`;
    const run = async (label: string, fn: () => Promise<unknown>) => {
      const t = performance.now();
      try {
        const v = await withTimeout(label, fn());
        steps[label] = `ok ${Math.round(performance.now() - t)}ms${v === null ? " (null)" : ""}`;
        return v;
      } catch (e) {
        steps[label] = `fail: ${describeError(e)}`;
        return undefined;
      }
    };
    const eventual = getStore(name);
    await run("set", () => eventual.setJSON(key, { at: new Date().toISOString() }));
    await run("get-eventual", () => eventual.get(key, { type: "json" }));
    await run("get-strong", () => getStore({ name, consistency: "strong" }).get(key, { type: "json" }));
    await run("delete", () => eventual.delete(key));
    const failed = Object.values(steps).some((s) => s.startsWith("fail"));
    if (failed) throw new Error(`blobs steps: ${JSON.stringify(steps)}`);
    return { storeName: name, steps };
  });
}

export function probeAi() {
  return timed("ai-gateway", async () => {
    if (!process.env.ANTHROPIC_BASE_URL) {
      throw new Error("ANTHROPIC_BASE_URL is not set: AI Gateway is inactive (needs one production deploy on a credit plan)");
    }
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic();
    const model = process.env.TRUEZEHN_AI_MODEL ?? "claude-haiku-5-5";
    const res = await client.messages.create({
      model,
      max_tokens: 16,
      messages: [{ role: "user", content: "Reply with the single word: ready" }],
    });
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    return { model, text, usage: res.usage };
  });
}

export async function runAllProbes(options: { ai?: boolean } = {}): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [probeEnvironment(), await probeDatabase(), await probeBlobs()];
  if (options.ai) results.push(await probeAi());
  return results;
}
