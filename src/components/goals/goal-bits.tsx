import { CircleAlertIcon, TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import type { GoalStatus } from "@/server/db/schema/goals";
import { STATUS_LABELS, type RiskSignal } from "@/server/goals/rules";

const statusVariant: Record<GoalStatus, "muted" | "success" | "attention" | "destructive" | "info"> = { not_started: "muted", on_track: "success", at_risk: "attention", off_track: "destructive", done: "info" };

export function GoalStatusBadge({ status }: { status: GoalStatus }) {
  return <Badge variant={statusVariant[status]}>{STATUS_LABELS[status]}</Badge>;
}

export function GoalProgress({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <Progress value={value} aria-label={`${label}: ${Math.round(value)}% complete`} className="h-1.5 flex-1" />
      <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{Math.round(value)}%</span>
    </div>
  );
}

/** Suggested risk from the at-risk rules. It never overrides the owner's status. */
export function RiskFlag({ risk, compact = false }: { risk: RiskSignal; compact?: boolean }) {
  if (risk.level === "ok") return null;
  const Icon = risk.level === "off_track" ? CircleAlertIcon : TriangleAlertIcon;
  const text = risk.level === "off_track" ? "Looks off track" : "Looks at risk";
  return compact ? (
    <span className="inline-flex items-center gap-1 text-xs text-attention" title={risk.reasons.join(" ")}>
      <Icon className="size-3.5" aria-hidden />
      {text}
      <span className="sr-only">: {risk.reasons.join(" ")}</span>
    </span>
  ) : (
    <div className="flex items-start gap-2 rounded-md border border-attention/40 bg-attention/10 p-3 text-sm">
      <Icon className="mt-0.5 size-4 shrink-0 text-attention" aria-hidden />
      <div>
        <p className="font-medium">{text}</p>
        <ul className="text-muted-foreground">
          {risk.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Progress over time from published updates (FR-044). A step line; one dot per update. */
export function ProgressHistoryChart({ points, label }: { points: { at: string; progress: number; when: string }[]; label: string }) {
  if (points.length < 2) return <p className="text-sm text-muted-foreground">The chart appears after the second update.</p>;
  const W = 600;
  const H = 140;
  const pad = 8;
  const t0 = new Date(points[0].at).getTime();
  const t1 = new Date(points[points.length - 1].at).getTime();
  const x = (t: string) => pad + (t1 === t0 ? 0 : ((new Date(t).getTime() - t0) / (t1 - t0)) * (W - 2 * pad));
  const y = (p: number) => H - pad - (p / 100) * (H - 2 * pad);
  let d = `M ${x(points[0].at)} ${y(points[0].progress)}`;
  for (let i = 1; i < points.length; i++) d += ` H ${x(points[i].at)} V ${y(points[i].progress)}`;
  return (
    <figure className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" role="img" aria-label={`${label}: progress went from ${Math.round(points[0].progress)}% to ${Math.round(points[points.length - 1].progress)}% over ${points.length} updates`}>
        {[0, 50, 100].map((g) => (
          <line key={g} x1={pad} x2={W - pad} y1={y(g)} y2={y(g)} className="stroke-border" strokeDasharray="4 4" />
        ))}
        <path d={d} fill="none" className="stroke-primary" strokeWidth={2.5} />
        {points.map((p) => (
          <circle key={p.at} cx={x(p.at)} cy={y(p.progress)} r={4} className="fill-primary">
            <title>
              {p.when}: {Math.round(p.progress)}%
            </title>
          </circle>
        ))}
      </svg>
      <figcaption className="flex justify-between text-xs text-muted-foreground">
        <span>{points[0].when}</span>
        <span>{points[points.length - 1].when}</span>
      </figcaption>
    </figure>
  );
}

export function ConfidenceTrail({ points }: { points: { id: string; confidence: number; when: string }[] }) {
  if (!points.length) return <p className="text-sm text-muted-foreground">Confidence is recorded with each update.</p>;
  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Confidence over time, oldest first">
      {points.map((p, i) => {
        const prev = points[i - 1]?.confidence;
        const arrow = prev === undefined ? "" : p.confidence > prev ? " ↑" : p.confidence < prev ? " ↓" : "";
        const v = p.confidence >= 7 ? "success" : p.confidence >= 4 ? "attention" : "destructive";
        return (
          <li key={p.id}>
            <Badge variant={v} title={p.when}>
              {p.confidence}/10{arrow}
              <span className="sr-only"> on {p.when}</span>
            </Badge>
          </li>
        );
      })}
    </ol>
  );
}
