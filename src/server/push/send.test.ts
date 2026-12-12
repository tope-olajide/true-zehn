import { describe, expect, it, vi } from "vitest";

vi.mock("../db", () => ({ getDb: () => ({}) }));
import { classifyPushError } from "./send";

describe("@FR-085 @FR-086 @FR-088 push delivery errors", () => {
  it("removes subscriptions the push service says are gone", () => {
    expect(classifyPushError(404, 0)).toBe("remove");
    expect(classifyPushError(410, 0)).toBe("remove");
  });
  it("keeps devices through transient errors, then gives up after 5 in a row", () => {
    expect(classifyPushError(500, 0)).toBe("keep");
    expect(classifyPushError(429, 3)).toBe("keep");
    expect(classifyPushError(500, 4)).toBe("remove");
    expect(classifyPushError(undefined, 0)).toBe("keep");
  });
});
