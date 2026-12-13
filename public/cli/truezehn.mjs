#!/usr/bin/env node
// TrueZehn CLI (Task 33). One file, no dependencies, Node 20+.
// Download: curl -fsSLO https://<your-truezehn>/cli/truezehn.mjs && node truezehn.mjs help
// Auth: TRUEZEHN_URL and TRUEZEHN_KEY (a tzak_ API key), or `truezehn login <url> <key>`.
import { readFile, writeFile, chmod } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const CONFIG = join(homedir(), ".truezehn.json");
const KINDS = ["shipped", "progress", "decision", "blocker", "plan", "action"];
const STATUSES = ["not_started", "on_track", "at_risk", "off_track", "done"];

export const HELP = `truezehn <command>

  login <url> <key>          Save the site URL and a tzak_ API key (in ~/.truezehn.json)
  whoami                     Show the workspace, role and permissions of the key
  log <kind> <title>         Log work. Kinds: ${KINDS.join(", ")}
      [--body text] [--private] [--id idempotency-key]
  activity [--kind k] [--since 2026-12-01] [--limit 20]
  goals                      Goals you can see
  update <goal-id> <status> <text>   Post a goal update. Statuses: ${STATUSES.join(", ")}
  memory <query>             Search decisions, lessons and processes
  brief [topic]              Agent briefing (MCP agent_briefing)
  drift <plan>               Check a plan against recorded decisions (exit 2 on conflict)
  mcp-config                 Print MCP client config for Claude Code, Cursor and others
`;

/** Splits argv into positionals and --flags (flags without a value are true). */
export function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags[k] = next;
        i++;
      } else flags[k] = true;
    } else pos.push(a);
  }
  return { pos, flags };
}

export async function loadConfig(env = process.env, path = CONFIG) {
  if (env.TRUEZEHN_URL && env.TRUEZEHN_KEY) return { url: env.TRUEZEHN_URL.replace(/\/$/, ""), key: env.TRUEZEHN_KEY };
  try {
    const c = JSON.parse(await readFile(path, "utf8"));
    if (c.url && c.key) return { url: String(c.url).replace(/\/$/, ""), key: String(c.key) };
  } catch {
    /* no config yet */
  }
  return null;
}

class CliError extends Error {
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
}

async function call(cfg, method, path, body, extraHeaders = {}) {
  const res = await fetch(`${cfg.url}${path}`, {
    method,
    headers: { Authorization: `Bearer ${cfg.key}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text.slice(0, 200) };
  }
  if (!res.ok) throw new CliError(`${res.status}: ${data.error ?? "request failed"}${data.issues ? `\n  ${data.issues.join("\n  ")}` : ""}`);
  return data;
}

/** Calls one MCP tool over Streamable HTTP (stateless JSON). */
export async function mcpTool(cfg, name, args) {
  const res = await fetch(`${cfg.url}/api/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    signal: AbortSignal.timeout(60_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new CliError(`${res.status}: ${data.error?.message ?? "MCP call failed"}`);
  const out = (data.result?.content ?? []).map((c) => c.text ?? "").join("\n");
  if (data.result?.isError) throw new CliError(out || "The tool refused.");
  return out;
}

/** Runs one command; returns the text to print and the exit code. Exported for tests. */
export async function run(argv, { env = process.env, configPath = CONFIG } = {}) {
  const { pos, flags } = parseArgs(argv);
  const [cmd, ...rest] = pos;
  if (!cmd || cmd === "help" || flags.help) return { out: HELP, code: 0 };
  if (cmd === "login") {
    const [url, key] = rest;
    if (!/^https?:\/\//.test(url ?? "") || !/^tzak_[A-Za-z0-9_-]{43}$/.test(key ?? "")) throw new CliError("Usage: truezehn login https://your-site tzak_…");
    const cfg = { url: url.replace(/\/$/, ""), key };
    const me = await call(cfg, "GET", "/api/v1/me");
    await writeFile(configPath, JSON.stringify(cfg, null, 2), { mode: 0o600 });
    await chmod(configPath, 0o600).catch(() => {});
    return { out: `Logged in to ${me.workspace} as ${me.role}. Saved to ${configPath}.`, code: 0 };
  }
  const cfg = await loadConfig(env, configPath);
  if (cmd === "mcp-config") {
    const url = cfg?.url ?? "https://your-truezehn";
    return {
      out: [
        "Claude Code:",
        `  claude mcp add --transport http truezehn ${url}/api/mcp --header "Authorization: Bearer $TRUEZEHN_KEY"`,
        "Cursor (~/.cursor/mcp.json), VS Code and Kiro (mcp.json):",
        JSON.stringify({ mcpServers: { truezehn: { url: `${url}/api/mcp`, headers: { Authorization: "Bearer ${TRUEZEHN_KEY}" } } } }, null, 2),
        "Claude Desktop and stdio-only clients:",
        `  npx mcp-remote ${url}/api/mcp --header "Authorization: Bearer $TRUEZEHN_KEY"`,
      ].join("\n"),
      code: 0,
    };
  }
  if (!cfg) throw new CliError("Not logged in. Run: truezehn login <url> <tzak_ key>, or set TRUEZEHN_URL and TRUEZEHN_KEY.");
  switch (cmd) {
    case "whoami": {
      const me = await call(cfg, "GET", "/api/v1/me");
      return { out: `${me.workspace} · ${me.role} · ${me.scopes.join(", ")}`, code: 0 };
    }
    case "log": {
      const [kind, ...words] = rest;
      if (!KINDS.includes(kind) || !words.length) throw new CliError(`Usage: truezehn log <${KINDS.join("|")}> <title>`);
      const r = await call(cfg, "POST", "/api/v1/activities", { kind, title: words.join(" "), ...(typeof flags.body === "string" ? { body: flags.body } : {}), visibility: flags.private ? "private" : "workspace" }, typeof flags.id === "string" ? { "Idempotency-Key": flags.id } : {});
      return { out: r.duplicate ? `Already logged (${r.id}).` : `Logged ${kind}: ${words.join(" ")} (${r.id})`, code: 0 };
    }
    case "activity": {
      const q = new URLSearchParams();
      for (const k of ["kind", "since", "limit"]) if (typeof flags[k] === "string") q.set(k, flags[k]);
      const r = await call(cfg, "GET", `/api/v1/activities?${q}`);
      return { out: r.data.map((a) => `${a.occurred_at.slice(0, 10)}  ${a.kind.padEnd(8)} ${a.title}  (${a.actor.name})`).join("\n") || "Nothing yet.", code: 0 };
    }
    case "goals": {
      const r = await call(cfg, "GET", "/api/v1/goals");
      return { out: r.data.map((g) => `${g.id}  ${String(g.progress).padStart(3)}%  ${g.status.padEnd(11)} ${g.title}`).join("\n") || "No goals.", code: 0 };
    }
    case "update": {
      const [id, status, ...words] = rest;
      if (!/^[0-9a-f-]{36}$/.test(id ?? "") || !STATUSES.includes(status) || !words.length) throw new CliError(`Usage: truezehn update <goal-id> <${STATUSES.join("|")}> <text>`);
      const r = await call(cfg, "POST", `/api/v1/goals/${id}/updates`, { status, body: words.join(" ") });
      return { out: `Update posted (${r.id}).`, code: 0 };
    }
    case "memory": {
      if (!rest.length) throw new CliError("Usage: truezehn memory <query>");
      const r = await call(cfg, "GET", `/api/v1/memory?q=${encodeURIComponent(rest.join(" "))}`);
      return { out: r.data.map((m) => `${m.type.padEnd(8)} ${m.title}${m.status !== "active" ? ` (${m.status})` : ""}`).join("\n") || "Nothing found.", code: 0 };
    }
    case "brief":
      return { out: await mcpTool(cfg, "agent_briefing", rest.length ? { topic: rest.join(" ") } : {}), code: 0 };
    case "drift": {
      if (!rest.length) throw new CliError("Usage: truezehn drift <plan>");
      const r = JSON.parse(await mcpTool(cfg, "drift_check", { plan: rest.join(" ") }));
      const lines = [r.summary, ...r.conflicts.map((f) => `CONFLICT  ${f.title}: ${f.reason} ${f.url}`), ...r.replaced.map((f) => `REPLACED  ${f.title}: ${f.reason} ${f.url}`), ...r.follow.map((f) => `FOLLOW    ${f.title} ${f.url}`)];
      return { out: lines.join("\n"), code: r.verdict === "conflict" ? 2 : 0 };
    }
    default:
      throw new CliError(`Unknown command "${cmd}".\n\n${HELP}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  run(process.argv.slice(2))
    .then(({ out, code }) => {
      console.log(out);
      process.exit(code);
    })
    .catch((e) => {
      console.error(e.message ?? e);
      process.exit(e.code ?? 1);
    });
}
