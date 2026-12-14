/** Retention rules (FR-075), pure. Audit history is always kept at least a year. */
export const RETENTION_KINDS = ["activity", "checkins", "notifications", "ask", "aiUsage", "audit"] as const;
export type RetentionKind = (typeof RETENTION_KINDS)[number];
export type Retention = Partial<Record<RetentionKind, number>>;
export const RETENTION_CHOICES = [0, 30, 90, 180, 365, 730, 1825] as const;
const MIN_DAYS: Partial<Record<RetentionKind, number>> = { audit: 365 };

export function retentionCutoffs(r: Retention, now = new Date()): Record<RetentionKind, Date | null> {
  const out = {} as Record<RetentionKind, Date | null>;
  for (const k of RETENTION_KINDS) {
    const raw = r[k];
    const days = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? Math.max(raw, MIN_DAYS[k] ?? 0) : 0;
    out[k] = days ? new Date(now.getTime() - days * 86_400_000) : null;
  }
  return out;
}

export const RETENTION_LABELS: Record<RetentionKind, string> = {
  activity: "Activity (work logged, imported from tools)",
  checkins: "Check-ins",
  notifications: "Notifications",
  ask: "Ask Zehn conversations",
  aiUsage: "AI usage records",
  audit: "Audit log (at least 1 year)",
};
