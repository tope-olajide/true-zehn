/**
 * Input checks for channel setup (FR-085). Pure and function-safe. Webhook URLs are restricted to
 * Microsoft's Workflows hosts, so a pasted URL can never make TrueZehn call an internal address.
 */

const TEAMS_HOSTS = [/\.logic\.azure\.com$/i, /\.powerplatform\.com$/i, /\.powerautomate\.com$/i];

export type Check<T> = { ok: true; value: T } | { ok: false; error: string };

export function teamsWebhookUrl(raw: string): Check<string> {
  const value = raw.trim();
  if (!value) return { ok: false, error: "Paste the webhook URL from the Teams workflow." };
  if (value.length > 2000) return { ok: false, error: "That URL is too long to be a Teams workflow URL." };
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return { ok: false, error: "That isn't a URL." };
  }
  if (u.protocol !== "https:") return { ok: false, error: "The URL must start with https://." };
  if (u.username || u.password) return { ok: false, error: "The URL can't contain a username or password." };
  if (u.port && u.port !== "443") return { ok: false, error: "The URL must use the standard HTTPS port." };
  if (/\.webhook\.office\.com$/i.test(u.hostname))
    return { ok: false, error: "That's an Office 365 connector URL, which Microsoft retired. Create a Workflows webhook instead (see the guide)." };
  if (!TEAMS_HOSTS.some((h) => h.test(u.hostname))) return { ok: false, error: "That isn't a Microsoft Teams Workflows URL. It should end in logic.azure.com or powerplatform.com." };
  if (u.pathname.length < 2) return { ok: false, error: "The URL is missing its workflow path." };
  return { ok: true, value: u.toString() };
}

/** Slack member IDs look like U0123ABCD (or W… on Enterprise Grid). */
export function slackMemberId(raw: string): Check<string> {
  const value = raw.trim().toUpperCase();
  return /^[UW][A-Z0-9]{6,20}$/.test(value) ? { ok: true, value } : { ok: false, error: "Paste your Slack member ID. It starts with U, like U04ABCDE12." };
}

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[A-Za-z]{2,}$/;

export function isEmail(raw: string): boolean {
  return raw.length <= 254 && EMAIL.test(raw) && !raw.endsWith(".invalid");
}

/** "TrueZehn <notifications@mail.example.com>" or a bare address. */
export function parseSender(raw: string): Check<{ name: string | null; address: string; formatted: string }> {
  const value = raw.trim();
  const m = /^(?:"?([^"<>]{1,60}?)"?\s*)?<([^<>\s]+)>$/.exec(value);
  const name = m ? (m[1]?.trim() ?? null) || null : null;
  const address = (m ? m[2] : value).toLowerCase();
  if (!isEmail(address)) return { ok: false, error: "Enter a sender like: TrueZehn <notifications@mail.example.com>" };
  return { ok: true, value: { name, address, formatted: name ? `${name} <${address}>` : address } };
}

export function resendApiKey(raw: string): Check<string> {
  const value = raw.trim();
  return /^re_[A-Za-z0-9_]{16,}$/.test(value) ? { ok: true, value } : { ok: false, error: "Resend API keys start with re_. Create one under API Keys in Resend." };
}

/** Six digits, compared after stripping spaces. */
export function normalizeCode(raw: string): string | null {
  const v = raw.replace(/\s+/g, "");
  return /^\d{6}$/.test(v) ? v : null;
}
