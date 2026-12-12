import { describe, expect, it } from "vitest";
import {
  isPlaceholderEmail,
  LOCK_MINUTES,
  MAX_FAILURES,
  nextLockState,
  normalizeUsername,
  placeholderEmail,
  registerSchema,
  signupCapProblem,
  slugify,
  usernameProblem,
  utcDayStart,
} from "./rules";

describe("username rules @FR-092", () => {
  it("normalizes to lowercase and trims", () => {
    expect(normalizeUsername("  Ada.Lovelace ")).toBe("ada.lovelace");
  });

  it.each([
    ["ab", "at least"],
    ["a".repeat(31), "at most"],
    ["has space", "only lowercase"],
    ["dash-name", "only lowercase"],
    [".dot", "Start and end"],
    ["under_", "Start and end"],
    ["a..b", "two dots"],
    ["admin", "reserved"],
    ["judge", "reserved"],
  ])("rejects %s", (name, fragment) => {
    expect(usernameProblem(name)).toContain(fragment);
  });

  it.each(["ada", "ada.lovelace", "ada_99", "a1b"])("accepts %s", (name) => {
    expect(usernameProblem(name)).toBeNull();
  });

  it("lets the owner create reserved names such as judge", () => {
    expect(usernameProblem("judge", { allowReserved: true })).toBeNull();
  });
});

describe("placeholder emails @FR-092", () => {
  it("uses the reserved .invalid TLD and is detected", () => {
    const e = placeholderEmail("AbC-123_x");
    expect(e).toBe("u-abc123x@accounts.invalid");
    expect(isPlaceholderEmail(e)).toBe(true);
    expect(isPlaceholderEmail("ada@example.com")).toBe(false);
  });

  it("registration accepts a blank email and rejects placeholder addresses", () => {
    const base = { username: "ada", name: "Ada", password: "correct horse battery" };
    expect(registerSchema.parse({ ...base, email: "" }).email).toBeUndefined();
    expect(registerSchema.safeParse({ ...base, email: "x@accounts.invalid" }).success).toBe(false);
    expect(registerSchema.parse({ ...base, email: " Ada@Example.com " }).email).toBe("ada@example.com");
  });

  it("rejects the honeypot when filled and short passwords", () => {
    const base = { username: "ada", name: "Ada", email: "", password: "correct horse battery" };
    expect(registerSchema.safeParse({ ...base, website: "spam.example" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "short" }).success).toBe(false);
  });
});

describe("lockout and caps @FR-090", () => {
  it("locks after MAX_FAILURES consecutive failures", () => {
    const now = new Date("2026-12-11T10:00:00Z");
    let state = { failures: 0, lockedUntil: null as Date | null };
    for (let i = 0; i < MAX_FAILURES - 1; i++) state = nextLockState(state.failures, now);
    expect(state.lockedUntil).toBeNull();
    state = nextLockState(state.failures, now);
    expect(state.lockedUntil?.getTime()).toBe(now.getTime() + LOCK_MINUTES * 60_000);
  });

  it("enforces daily and total sign-up caps", () => {
    const limits = { dailySignups: 2, totalSignups: 15 };
    expect(signupCapProblem({ today: 1, total: 3 }, limits)).toBeNull();
    expect(signupCapProblem({ today: 2, total: 3 }, limits)).toContain("paused for today");
    expect(signupCapProblem({ today: 0, total: 15 }, limits)).toContain("closed");
    // An invite skips the daily cap, never the total cap.
    expect(signupCapProblem({ today: 2, total: 3 }, limits, { invited: true })).toBeNull();
    expect(signupCapProblem({ today: 2, total: 15 }, limits, { invited: true })).toContain("closed");
  });

  it("computes the UTC day start", () => {
    expect(utcDayStart(new Date("2026-12-11T23:30:00+01:00")).toISOString()).toBe("2026-12-11T00:00:00.000Z");
  });
});

describe("workspace slugs", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("Northstar Studio")).toBe("northstar-studio");
    expect(slugify("Café  Équipe!")).toBe("cafe-equipe");
    expect(slugify("!!!")).toBe("workspace");
  });
});
