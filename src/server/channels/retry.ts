/**
 * Retry rules for outbound channels (FR-086, FR-088). Pure. Transient errors retry with backoff;
 * errors that mean the destination is gone mark the channel disconnected and stop retrying.
 */
export type Provider = "email" | "slack" | "teams";
export type Outcome = "ok" | "retry" | "permanent" | "disconnected";

export const MAX_ATTEMPTS = 4;
/** Wait before attempt 2, 3 and 4. */
export const BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000] as const;

const SLACK_DISCONNECTED = new Set(["invalid_auth", "account_inactive", "token_revoked", "token_expired", "not_authed", "missing_scope", "user_not_found", "channel_not_found", "is_archived", "channel_is_archived", "no_service", "team_disabled", "user_disabled"]);
const SLACK_RETRY = new Set(["ratelimited", "rate_limited", "internal_error", "fatal_error", "service_unavailable", "request_timeout"]);

/**
 * `status` 0 means the request never got an answer (network error or timeout). `apiError` is
 * Slack's `error` field or response text.
 */
export function classify(provider: Provider, status: number, apiError?: string | null): Outcome {
  const err = apiError?.trim().toLowerCase() ?? "";
  if (provider === "slack" && err) {
    if (SLACK_RETRY.has(err)) return "retry";
    if (SLACK_DISCONNECTED.has(err)) return "disconnected";
  }
  if (status >= 200 && status < 300) return provider === "slack" && err ? "permanent" : "ok";
  if (status === 0 || status === 408 || status === 429 || status >= 500) return "retry";
  if (status === 401 || status === 403 || status === 404 || status === 410) return "disconnected";
  return "permanent";
}

export type Step = { status: "sent" | "queued" | "failed" | "dead"; attempts: number; delayMs: number | null };

/** What to record after an attempt, given how many attempts came before it. */
export function nextStep(previousAttempts: number, outcome: Outcome): Step {
  const attempts = previousAttempts + 1;
  if (outcome === "ok") return { status: "sent", attempts, delayMs: null };
  if (outcome === "retry") {
    if (attempts >= MAX_ATTEMPTS) return { status: "dead", attempts, delayMs: null };
    return { status: "queued", attempts, delayMs: BACKOFF_MS[attempts - 1] ?? BACKOFF_MS[BACKOFF_MS.length - 1] };
  }
  return { status: "failed", attempts, delayMs: null };
}

const PROVIDER_LABEL: Record<Provider, string> = { email: "Email", slack: "Slack", teams: "Microsoft Teams" };

/** Plain-language reason for the delivery record and the dead-letter view. */
export function describe(provider: Provider, outcome: Outcome, status: number, apiError?: string | null): string | null {
  if (outcome === "ok") return null;
  const label = PROVIDER_LABEL[provider];
  const detail = apiError ? `: ${apiError.slice(0, 80)}` : status ? ` (HTTP ${status})` : "";
  if (outcome === "disconnected") {
    if (provider === "teams") return `The Teams workflow is off or was deleted${detail}. Reconnect it.`;
    if (provider === "email") return `Email sending was refused${detail}. The instance owner should check the Resend API key.`;
    return `Slack refused the message${detail}. Reconnect Slack.`;
  }
  if (outcome === "retry") return status === 0 ? `${label} didn't answer in time.` : `${label} is busy or unavailable${detail}.`;
  return `${label} rejected the message${detail}.`;
}
