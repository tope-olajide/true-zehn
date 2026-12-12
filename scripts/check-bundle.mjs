// Landing-page weight budget (docs/quality-requirements.md §7): first load under 300 KB (gzip).
// Reads the prerendered HTML and sums the gzip size of every script and stylesheet it references.
// Run after `npm run build`: node scripts/check-bundle.mjs
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BUDGET_KB = 300;
const htmlPath = join(".next", "server", "app", "index.html");
if (!existsSync(htmlPath)) {
  console.error(`Missing ${htmlPath}. Run "npm run build" first.`);
  process.exit(1);
}
const html = readFileSync(htmlPath, "utf8");
const assets = new Set(
  [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]),
);

let total = gzipSync(html).length;
const rows = [["index.html", total]];
for (const url of assets) {
  const file = join(".next", url.replace(/^\/_next\//, ""));
  if (!existsSync(file)) continue;
  const size = gzipSync(readFileSync(file)).length;
  rows.push([url.split("/").pop(), size]);
  total += size;
}
rows.sort((a, b) => b[1] - a[1]);
for (const [name, size] of rows.slice(0, 12)) console.log(`${(size / 1024).toFixed(1).padStart(7)} KB  ${name}`);
console.log(`\nTotal first load (gzip): ${(total / 1024).toFixed(1)} KB (budget ${BUDGET_KB} KB, ${assets.size} assets)`);
if (total / 1024 > BUDGET_KB) process.exit(1);
