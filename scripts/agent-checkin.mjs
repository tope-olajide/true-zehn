#!/usr/bin/env node
// Posts a check-in (and optionally a shipped activity) as an agent teammate.
// Used by the build agent after each task. Token and URL come from env or .env.local:
//   TRUEZEHN_URL=https://… TRUEZEHN_AGENT_TOKEN=tzat_… node scripts/agent-checkin.mjs \
//     --team core --progress "Finished Task 12" --plan "Task 13" [--shipped "Agent teammates" --id task-12]
import { existsSync, readFileSync } from "node:fs";

const env = { ...process.env };
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0 && !line.startsWith("#") && env[line.slice(0, i)] === undefined) env[line.slice(0, i)] = line.slice(i + 1).trim();
  }
}
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "true"]] : acc), []),
);
const base = env.TRUEZEHN_URL;
const token = env.TRUEZEHN_AGENT_TOKEN;
if (!base || !token) {
  console.error("Set TRUEZEHN_URL and TRUEZEHN_AGENT_TOKEN (env or .env.local).");
  process.exit(1);
}

async function post(path, body) {
  const res = await fetch(`${base}${path}?immediate=true`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} ${res.status}: ${text}`);
  return text;
}

const checkin = Object.fromEntries(Object.entries({ team: args.team, progress: args.progress, plan: args.plan?.replaceAll("\\n", "\n"), learning: args.learning }).filter(([, v]) => v));
if (args.blocker) checkin.blockers = [{ text: args.blocker, ...(args["waiting-on"] ? { waitingOn: args["waiting-on"] } : {}) }];
console.log("check-in:", await post("/api/v1/agent/checkins", checkin));
if (args.shipped) {
  console.log(
    "activity:",
    await post("/api/v1/agent/activities", { id: args.id ?? `shipped-${Date.now()}`, kind: "shipped", title: args.shipped, ...(args.team ? { team: args.team } : {}), ...(args.url ? { url: args.url } : {}) }),
  );
}
