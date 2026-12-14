import { describe, expect, it } from "vitest";
import { buildTree, depthOf, flattenTree, parentProblem } from "./tree";

const t = (id: string, parentTeamId: string | null = null) => ({ id, parentTeamId, name: id });

describe("team tree", () => {
  const all = [t("eng"), t("web", "eng"), t("api", "eng"), t("design"), t("ui", "web")];

  it("builds a sorted forest with depths", () => {
    const flat = flattenTree(buildTree(all, (x) => x.name));
    expect(flat.map((n) => `${n.depth}:${n.id}`)).toEqual(["0:design", "0:eng", "1:api", "1:web", "2:ui"]);
  });

  it("promotes teams whose parent is hidden to roots", () => {
    const visible = all.filter((x) => x.id !== "eng");
    const roots = buildTree(visible, (x) => x.name).map((n) => n.id);
    expect(roots).toEqual(["api", "design", "web"]);
  });

  it("measures depth", () => {
    expect(depthOf(all, "eng")).toBe(0);
    expect(depthOf(all, "ui")).toBe(2);
  });

  it("rejects cycles, self-parenting, unknown parents, and overly deep nesting", () => {
    expect(parentProblem(all, "eng", "ui")).toMatch(/own sub-teams/);
    expect(parentProblem(all, "eng", "eng")).toMatch(/own parent/);
    expect(parentProblem(all, "eng", "elsewhere")).toMatch(/this workspace/);
    expect(parentProblem(all, null, "ui")).toBeNull(); // depth 3 of 4
    expect(parentProblem([...all, t("deep", "ui")], null, "deep")).toMatch(/levels deep/);
    expect(parentProblem(all, "eng", "design")).toBeNull(); // eng subtree height 3 + design depth 0 + 1 = 4
    expect(parentProblem(all, "eng", null)).toBeNull();
  });
});
