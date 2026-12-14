import "server-only";
import type { RoutineValues } from "@/components/settings/routine-form";
import { formatDate, WEEKDAYS } from "@/lib/time";
import { requireWorkspace } from "@/server/workspaces/context";
import { mySchedules } from "./engine";


export async function routineValues(slug: string) {
  const { actor, workspace } = await requireWorkspace(slug);
  const { schedules, runs } = await mySchedules(actor);
  const by = (k: string) => schedules.find((s) => s.kind === k);
  const b = by("brief");
  const c = by("checkin_reminder");
  const p = by("weekly_planning");
  const wr = by("weekly_recap");
  const tz = b?.timeZone ?? workspace.timezone;
  const v: RoutineValues = {
    timeZone: tz,
    brief: { time: b?.time ?? "08:30", days: b?.days ?? [1, 2, 3, 4, 5], enabled: Boolean(b?.enabled ?? 1), next: b?.enabled && b.nextRunAt ? formatDate(b.nextRunAt, workspace.dateFormat, tz, { withTime: true }) : null },
    checkin: { time: c?.time ?? "10:00", days: c?.days ?? [1, 2, 3, 4, 5], enabled: Boolean(c?.enabled ?? 1) },
    planning: { enabled: Boolean(p?.enabled ?? 1), weekday: WEEKDAYS[workspace.weekStart] },
    recap: { enabled: Boolean(wr?.enabled ?? 0), weekday: WEEKDAYS[(workspace.weekStart + 4) % 7] },
  };
  return { v, runs: runs.map((r) => ({ ...r, kind: schedules.find((s) => s.id === r.scheduleId)?.kind ?? "brief", when: formatDate(r.slotAt, workspace.dateFormat, tz, { withTime: true }) })) };
}

