// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentBadge, goalStatuses, SourceBadge, sources, StatusBadge, VisibilityBadge } from "./badges";

describe("design system badges", () => {
  it("every goal status has a text label and an icon (never color alone)", () => {
    for (const [key, def] of Object.entries(goalStatuses)) {
      expect(def.label, key).toBeTruthy();
      expect(def.icon, key).toBeTruthy();
    }
    render(<StatusBadge status="at_risk" />);
    const badge = screen.getByText("At risk");
    expect(badge.closest("[data-slot=badge]")?.querySelector("svg")).not.toBeNull();
  });

  it("labels sample, AI, and agent content explicitly", () => {
    expect(sources.sample.label).toBe("Sample");
    render(
      <>
        <SourceBadge source="sample" />
        <SourceBadge source="ai" />
        <AgentBadge />
        <VisibilityBadge visibility="private" />
      </>,
    );
    for (const text of ["Sample", "AI", "Agent", "Private"]) expect(screen.getByText(text)).toBeTruthy();
  });

  it("allows a custom source label", () => {
    render(<SourceBadge source="sample" label="Sample chapters" />);
    expect(screen.getByText("Sample chapters")).toBeTruthy();
  });
});
