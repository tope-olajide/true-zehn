import { BotIcon, ClockIcon } from "lucide-react";
import Link from "next/link";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Badge } from "@/components/ui/badge";
import { localTime } from "@/lib/time";
import type { MemberRow } from "@/server/members/service";

export function PersonCard({ person, slug, workspaceZone, now }: { person: MemberRow; slug: string; workspaceZone: string; now: Date }) {
  const zone = person.timezone ?? workspaceZone;
  return (
    <li className="flex items-start gap-3 rounded-lg border p-3">
      <MemberAvatar name={person.name} avatarKey={person.avatarKey} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          {person.username ? (
            <Link href={`/w/${slug}/people/${person.username}`} className="truncate font-medium underline-offset-4 hover:underline">
              {person.name}
            </Link>
          ) : (
            <span className="truncate font-medium">{person.name}</span>
          )}
          {person.memberType === "agent" ? (
            <Badge variant="agent">
              <BotIcon data-icon="inline-start" aria-hidden />
              Agent
            </Badge>
          ) : null}
        </div>
        {person.title ? <p className="truncate text-sm text-muted-foreground">{person.title}</p> : null}
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ClockIcon className="size-3.5" aria-hidden />
          <span>
            {localTime(zone, now)} local time<span className="sr-only"> in {zone}</span>
          </span>
        </p>
        {person.teams.length ? (
          <ul className="flex flex-wrap gap-1" aria-label="Teams">
            {person.teams.map((t) => (
              <li key={t.id}>
                <Badge variant="muted">{t.name}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
}
