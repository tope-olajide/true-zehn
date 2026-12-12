import { describe, expect, it } from "vitest";
import { hopTarget, isStale, MAX_HOP_MS, nextRun, runDate, snapToSlot, zonedTime } from "./rules";

const weekdays = [1, 2, 3, 4, 5];

describe("@FR-013 @FR-081 @FR-089 next run (DST-safe)", () => {
  it("Africa/Lagos (UTC+1, no DST)", () => {
    const s = { time: "08:30", days: weekdays, timeZone: "Africa/Lagos" };
    expect(nextRun(s, new Date("2026-12-14T06:00:00Z"))?.toISOString()).toBe("2026-12-14T07:30:00.000Z"); // Mon, later today
    expect(nextRun(s, new Date("2026-12-14T07:30:00Z"))?.toISOString()).toBe("2026-12-15T07:30:00.000Z"); // strictly after
    expect(nextRun(s, new Date("2026-12-18T09:00:00Z"))?.toISOString()).toBe("2026-12-21T07:30:00.000Z"); // Fri → Mon
  });
  it("America/Los_Angeles spring forward (Mar 8, 2026): 08:00 stays 08:00 local", () => {
    const s = { time: "08:00", days: [0, 1, 2, 3, 4, 5, 6], timeZone: "America/Los_Angeles" };
    expect(nextRun(s, new Date("2026-03-07T17:00:00Z"))?.toISOString()).toBe("2026-03-08T15:00:00.000Z"); // PDT, UTC-7
    expect(nextRun(s, new Date("2026-03-06T17:00:00Z"))?.toISOString()).toBe("2026-03-07T16:00:00.000Z"); // PST, UTC-8
  });
  it("America/Los_Angeles fall back (Nov 1, 2026)", () => {
    const s = { time: "08:00", days: [0, 1, 2, 3, 4, 5, 6], timeZone: "America/Los_Angeles" };
    expect(nextRun(s, new Date("2026-10-31T16:00:00Z"))?.toISOString()).toBe("2026-11-01T16:00:00.000Z"); // PST
    expect(nextRun(s, new Date("2026-10-30T16:00:00Z"))?.toISOString()).toBe("2026-10-31T15:00:00.000Z"); // PDT
  });
  it("a time inside the spring-forward gap moves forward, not back", () => {
    expect(zonedTime(2026, 3, 8, 2, 30, "America/Los_Angeles").toISOString()).toBe("2026-03-08T10:30:00.000Z"); // 03:30 PDT
  });
  it("Europe/London across BST start (Mar 29, 2026)", () => {
    const s = { time: "09:00", days: [0, 1, 2, 3, 4, 5, 6], timeZone: "Europe/London" };
    expect(nextRun(s, new Date("2026-03-28T10:00:00Z"))?.toISOString()).toBe("2026-03-29T08:00:00.000Z");
    expect(nextRun(s, new Date("2026-03-27T10:00:00Z"))?.toISOString()).toBe("2026-03-28T09:00:00.000Z");
  });
  it("no days means no run; times snap to 15-minute slots", () => {
    expect(nextRun({ time: "08:00", days: [], timeZone: "UTC" }, new Date())).toBeNull();
    expect(snapToSlot("08:07")).toBe("08:00");
    expect(snapToSlot("08:08")).toBe("08:15");
    expect(snapToSlot("23:53")).toBe("00:00");
  });
  it("run date is the schedule's local date", () => {
    expect(runDate(new Date("2026-12-14T23:30:00Z"), "Africa/Lagos")).toBe("2026-12-15");
  });
});

describe("@FR-089 versioned events and long delays", () => {
  it("drops events from an older version or a disabled schedule", () => {
    expect(isStale({ version: 2 }, { version: 2, enabled: true })).toBe(false);
    expect(isStale({ version: 1 }, { version: 2, enabled: true })).toBe(true);
    expect(isStale({ version: 2 }, { version: 2, enabled: false })).toBe(true);
    expect(isStale({ version: 2 }, null)).toBe(true);
  });
  it("hops long waits in bounded steps", () => {
    expect(hopTarget(1_000, 0)).toBe(1_000);
    expect(hopTarget(MAX_HOP_MS * 2, 0)).toBe(MAX_HOP_MS);
  });
});
