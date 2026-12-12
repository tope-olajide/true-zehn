import { describe, expect, it } from "vitest";
import { formatDate, isValidTimeZone, isWorkingNow, localTime } from "./time";

describe("time helpers", () => {
  it("validates zones", () => {
    expect(isValidTimeZone("Africa/Lagos")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
  it("formats local time in a zone", () => {
    expect(localTime("Africa/Lagos", new Date("2026-12-11T08:05:00Z"))).toBe("09:05");
  });
  it("formats dates in the workspace format and zone", () => {
    const d = new Date("2026-12-11T23:30:00Z");
    expect(formatDate(d, "medium", "UTC")).toBe("Dec 11, 2026");
    expect(formatDate(d, "iso", "Africa/Lagos")).toBe("2026-12-12");
    expect(formatDate(d, "dmy", "UTC")).toBe("11/12/2026");
    expect(formatDate(d, "mdy", "UTC")).toBe("12/11/2026");
    expect(formatDate(d, "iso", "UTC", { withTime: true })).toBe("2026-12-11 23:30");
  });
  it("checks working hours in the person's zone", () => {
    const hours = { start: "09:00", end: "17:00", days: [1, 2, 3, 4, 5] };
    // Friday 08:30 UTC = 09:30 in Lagos
    expect(isWorkingNow(hours, "Africa/Lagos", new Date("2026-12-11T08:30:00Z"))).toBe(true);
    expect(isWorkingNow(hours, "Africa/Lagos", new Date("2026-12-11T07:30:00Z"))).toBe(false);
    // Saturday
    expect(isWorkingNow(hours, "Africa/Lagos", new Date("2026-12-12T10:00:00Z"))).toBe(false);
    // Overnight shift
    expect(isWorkingNow({ start: "22:00", end: "06:00", days: [5] }, "UTC", new Date("2026-12-11T23:00:00Z"))).toBe(true);
  });
});
