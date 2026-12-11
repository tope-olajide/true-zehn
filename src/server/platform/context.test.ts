import { describe, expect, it } from "vitest";
import { contextStoreName, getDeployContext } from "./context";

const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;

describe("deploy context", () => {
  it("reads CONTEXT", () => {
    expect(getDeployContext(env({ CONTEXT: "production" }))).toBe("production");
    expect(getDeployContext(env({ CONTEXT: "deploy-preview" }))).toBe("deploy-preview");
  });

  it("prefers the explicit override", () => {
    expect(
      getDeployContext(env({ TRUEZEHN_CONTEXT: "branch-deploy", CONTEXT: "production" })),
    ).toBe("branch-deploy");
  });

  it("detects local dev and falls back to unknown", () => {
    expect(getDeployContext(env({ NETLIFY_DEV: "true" }), "")).toBe("dev");
    expect(getDeployContext(env({}), "")).toBe("unknown");
  });

  it("uses the build-time context when runtime CONTEXT is missing (Netlify Next.js functions)", () => {
    expect(getDeployContext(env({}), "deploy-preview")).toBe("deploy-preview");
    expect(getDeployContext(env({}), "production")).toBe("production");
  });

  it("namespaces store names per context and keeps them valid", () => {
    expect(contextStoreName("ingest", "production")).toBe("production-ingest");
    expect(contextStoreName("a/b:c", "dev")).toBe("dev-a-b-c");
    expect(() => contextStoreName("x".repeat(70), "dev")).toThrow();
  });
});
