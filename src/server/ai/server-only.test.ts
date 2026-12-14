import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(p) ? [p] : [];
  });
}

describe("@FR-071 AI calls and secrets stay on the server", () => {
  it("AI modules are marked server-only", () => {
    for (const f of ["src/server/ai/gateway.ts", "src/server/ai/catalog.ts", "src/server/ai/usage.ts", "src/server/brief/service.ts"]) {
      expect(readFileSync(f, "utf8"), f).toMatch(/^import "server-only";/);
    }
  });
  it("no client component imports the AI gateway, usage ledger, or provider SDK", () => {
    const offenders = files("src")
      .filter((f) => /^["']use client["']/.test(readFileSync(f, "utf8")))
      .filter((f) => /@\/server\/ai\/|@anthropic-ai\/sdk|["']openai["']|@google\/genai|ANTHROPIC_|OPENAI_|GEMINI_/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
