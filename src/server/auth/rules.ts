import { z } from "zod";

// Account rules (docs/architecture.md §11). Pure functions so they can be unit-tested.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

/** Names that would impersonate the system or collide with routes. Reserved names such as `judge` are created only by the owner. */
export const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "root", "system", "owner", "support", "help", "security", "staff",
  "truezehn", "netlify", "api", "app", "setup", "sign-in", "signin", "register", "account", "settings",
  "judge", "judges", "demo", "sample", "null", "undefined", "me", "you", "everyone", "agent", "bot",
  "teams", "people", "join", "reset", "invite", "invites",
]);

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Returns a user-facing problem, or null when valid. Expects the normalized form. */
export function usernameProblem(username: string, { allowReserved = false } = {}): string | null {
  if (username.length < USERNAME_MIN) return `Use at least ${USERNAME_MIN} characters.`;
  if (username.length > USERNAME_MAX) return `Use at most ${USERNAME_MAX} characters.`;
  if (!/^[a-z0-9._]+$/.test(username)) return "Use only lowercase letters, numbers, dots, and underscores.";
  if (/^[._]|[._]$/.test(username)) return "Start and end with a letter or number.";
  if (/[._]{2}/.test(username)) return "Don't put two dots or underscores in a row.";
  if (!allowReserved && RESERVED_USERNAMES.has(username)) return "That name is reserved. Try another.";
  return null;
}

/** Placeholder for accounts created without an email. `.invalid` is reserved (RFC 2606) and is never mailed. */
export function placeholderEmail(randomId: string): string {
  return `u-${randomId.toLowerCase().replace(/[^a-z0-9]/g, "")}@accounts.invalid`;
}

export function isPlaceholderEmail(email: string): boolean {
  return email.endsWith("@accounts.invalid");
}

const usernameField = z
  .string()
  .transform(normalizeUsername)
  .superRefine((v, ctx) => {
    const problem = usernameProblem(v);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

const passwordField = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => (v === "" ? undefined : v))
  .pipe(z.email("Enter a valid email address, or leave it empty.").optional())
  .refine((v) => !v || !isPlaceholderEmail(v), "Enter a real email address, or leave it empty.");

export const registerSchema = z.object({
  username: usernameField,
  name: z.string().trim().min(1, "Enter your name.").max(80, "Use at most 80 characters."),
  email: optionalEmail,
  password: passwordField,
  // Honeypot: hidden from people, filled by naive bots.
  website: z.string().max(0).optional().default(""),
});

export const signInSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1, "Enter your username or email."),
  password: z.string().min(1, "Enter your password."),
});

export const setupSchema = registerSchema.extend({ token: z.string().min(1, "Enter the setup token.") });

/** Lockout: after this many consecutive failures, block sign-in for LOCK_MINUTES. */
export const MAX_FAILURES = 5;
export const LOCK_MINUTES = 15;

export function nextLockState(failures: number, now: Date): { failures: number; lockedUntil: Date | null } {
  const next = failures + 1;
  return {
    failures: next,
    lockedUntil: next >= MAX_FAILURES ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : null,
  };
}

/** UTC day key used for the daily sign-up cap. */
export function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Sign-up caps protect the Free plan's credits. A valid invite link skips the daily cap only;
 * the total cap always applies, because any workspace admin can create invites.
 */
export function signupCapProblem(
  counts: { today: number; total: number },
  limits: { dailySignups: number; totalSignups: number },
  { invited = false } = {},
): string | null {
  if (counts.total >= limits.totalSignups)
    return "New sign-ups are closed on this demo instance. Ask the owner to raise the limit, or explore the sample workspace.";
  if (!invited && counts.today >= limits.dailySignups)
    return "Sign-ups are paused for today on this demo instance. Try again tomorrow (UTC), or use an invite link from your team.";
  return null;
}

export function slugify(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "workspace"
  );
}
