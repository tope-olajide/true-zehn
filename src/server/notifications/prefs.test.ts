import { describe, expect, it } from "vitest";
import { defaultPrefs, resolveDelivery, withDefaults, type DeliveryContext } from "./prefs";

const none = { in_app: true, push: false, email: false, teams: false, slack: false };
const ctx = (o: Partial<DeliveryContext> = {}): DeliveryContext => ({
  now: new Date("2026-12-14T10:00:00Z"),
  localHHMM: "11:00",
  localWeekday: 1,
  workingDays: [1, 2, 3, 4, 5],
  focusUntil: null,
  snoozedUntil: null,
  configured: { ...none, push: true },
  ...o,
});

describe("@FR-080 @FR-016 preference resolution (quiet hours, digest)", () => {
  it("defaults: in-app on for everything, push on for interrupting categories", () => {
    const d = defaultPrefs();
    expect(d.categories.needs_you.channels).toMatchObject({ in_app: true, push: true });
    expect(d.categories.team_work.channels.push).toBe(false);
    expect(resolveDelivery("needs_you", null, d, ctx())).toEqual({ inApp: true, quiet: null, channels: [{ channel: "push", status: "queued", reason: null }] });
  });
  it("merges stored prefs over defaults", () => {
    const p = withDefaults({ categories: { team_work: { mode: "digest", channels: { ...none, in_app: false } } } } as never);
    expect(p.categories.team_work.channels.in_app).toBe(false);
    expect(p.categories.needs_you.channels.in_app).toBe(true);
    expect(p.quietHours.enabled).toBe(false);
  });
  it("turning a category off or muting a team stops it entirely", () => {
    const off = withDefaults({ categories: { needs_you: { mode: "immediate", channels: { ...none, in_app: false } } } } as never);
    expect(resolveDelivery("needs_you", null, off, ctx()).inApp).toBe(false);
    const muted = { ...defaultPrefs(), mutedTeams: ["t1"] };
    expect(resolveDelivery("needs_you", "t1", muted, ctx()).inApp).toBe(false);
    expect(resolveDelivery("needs_you", "t2", muted, ctx()).inApp).toBe(true);
  });
  it("quiet hours (overnight), focus mode, snooze and non-working days hold interruptions but keep in-app", () => {
    const q = { ...defaultPrefs(), quietHours: { enabled: true, start: "18:00", end: "08:00" } };
    const night = resolveDelivery("needs_you", null, q, ctx({ localHHMM: "23:30" }));
    expect(night).toEqual({ inApp: true, quiet: "quiet hours", channels: [{ channel: "push", status: "digest", reason: "Held: quiet hours" }] });
    expect(resolveDelivery("needs_you", null, q, ctx({ localHHMM: "07:59" })).quiet).toBe("quiet hours");
    expect(resolveDelivery("needs_you", null, q, ctx({ localHHMM: "08:00" })).quiet).toBeNull();
    expect(resolveDelivery("needs_you", null, defaultPrefs(), ctx({ focusUntil: new Date("2026-12-14T12:00:00Z") })).quiet).toBe("focus mode");
    expect(resolveDelivery("needs_you", null, defaultPrefs(), ctx({ focusUntil: new Date("2026-12-14T09:00:00Z") })).quiet).toBeNull();
    expect(resolveDelivery("needs_you", null, defaultPrefs(), ctx({ snoozedUntil: new Date("2026-12-15T00:00:00Z") })).quiet).toBe("snoozed");
    expect(resolveDelivery("needs_you", null, defaultPrefs(), ctx({ localWeekday: 6 })).quiet).toBe("not a working day");
  });
  it("unconfigured channels are recorded as suppressed with the reason; digest mode waits", () => {
    const p = withDefaults({ categories: { needs_you: { mode: "digest", channels: { ...none, push: true, email: true } } } } as never);
    expect(resolveDelivery("needs_you", null, p, ctx()).channels).toEqual([
      { channel: "push", status: "digest", reason: null },
      { channel: "email", status: "suppressed", reason: "Channel not configured" },
    ]);
  });
});
