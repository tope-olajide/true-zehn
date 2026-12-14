// Fails if a requirement whose tasks are all Done has no test tagged @FR-xxx.
// Source of truth: the traceability table in docs/implementation-plan.md.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const plan = readFileSync("docs/implementation-plan.md", "utf8");
const rows = [...plan.matchAll(/^\| (FR-\d{3}) \| [^|]+ \| (Planned|In progress|Done)(?: \([^|]*\))? \|$/gm)];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (["node_modules", ".next", ".git", ".netlify"].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(test|spec)\.(ts|tsx|mts)$/.test(name)) out.push(p);
  }
  return out;
}

const tagged = new Set();
for (const f of walk(".")) {
  for (const m of readFileSync(f, "utf8").matchAll(/@(FR-\d{3})/g)) tagged.add(m[1]);
}

const missing = rows.filter(([, id, status]) => status === "Done" && !tagged.has(id)).map((r) => r[1]);
console.log(`${rows.length} requirements, ${tagged.size} tagged in tests.`);
if (missing.length) {
  console.error(`Done requirements without a tagged test: ${missing.join(", ")}`);
  process.exit(1);
}
