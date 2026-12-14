import {
  ArrowUpRightIcon,
  BookOpenIcon,
  CheckCircle2Icon,
  CircleAlertIcon,
  GitMergeIcon,
  SunriseIcon,
  TargetIcon,
  TimerIcon,
} from "lucide-react";
import { AiLabel } from "@/components/shared/ai-label";
import { AgentBadge, SourceBadge, StatusBadge } from "@/components/shared/badges";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Kbd } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";

/**
 * Landing-page preview of a Morning Brief, built from the same components the app uses.
 * Clearly labelled Sample: the content is illustrative (fictional Northstar Studio).
 */
export function SampleBrief() {
  return (
    <Card className="w-full max-w-xl text-left shadow-2xl shadow-black/30" aria-label="Sample Morning Brief">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <SunriseIcon className="size-3.5 text-attention" aria-hidden />
          <span>Morning Brief · Thursday, Dec 10</span>
          <span aria-hidden>·</span>
          <span>Northstar Studio</span>
          <span className="ml-auto">
            <SourceBadge source="sample" />
          </span>
        </div>
        <p className="font-display text-h2 leading-tight text-balance">
          The index rollout is unblocked, and onboarding hit its first milestone.
        </p>
        <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          <li className="flex gap-2">
            <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            Ada merged the partial index change; p95 query time on Activity fell from 410 ms to 120 ms.
          </li>
          <li className="flex gap-2">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-attention" aria-hidden />
            Kemi is waiting on design review for the new check-in form since Tuesday.
          </li>
          <li className="flex gap-2">
            <BookOpenIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            The Postgres indexing article Musa saved is now linked to the performance goal.
          </li>
        </ul>
        <div className="flex items-center gap-3">
          <AiLabel model="claude-haiku-5-5" generatedAt="2026-12-10T07:00:00Z" />
          <span className="text-xs text-muted-foreground">3 sources behind each point</span>
        </div>
      </CardHeader>
      <Separator />
      <CardContent className="flex flex-col gap-4">
        <section aria-labelledby="sample-attention" className="flex flex-col gap-2">
          <h2 id="sample-attention" className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Your attention
          </h2>
          <ItemGroup className="gap-2">
            <Item role="listitem" variant="outline" size="sm">
              <ItemMedia variant="icon">
                <TimerIcon className="text-attention" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>Review the check-in form design</ItemTitle>
                <ItemDescription>Kemi asked you 2 days ago · blocks the onboarding milestone</ItemDescription>
              </ItemContent>
              <ArrowUpRightIcon className="size-4 text-muted-foreground" aria-hidden />
            </Item>
          </ItemGroup>
        </section>
        <section aria-labelledby="sample-moved" className="flex flex-col gap-2">
          <h2 id="sample-moved" className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            What moved
          </h2>
          <ItemGroup className="gap-1">
            <Item role="listitem" size="xs">
              <ItemMedia variant="icon">
                <GitMergeIcon className="text-success" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle className="font-normal">PR #214 · Partial index on activity(workspace_id, occurred_at)</ItemTitle>
              </ItemContent>
              <Avatar className="size-5">
                <AvatarFallback className="text-[0.6rem]">AO</AvatarFallback>
              </Avatar>
            </Item>
            <Item role="listitem" size="xs">
              <ItemMedia variant="icon">
                <TargetIcon className="text-primary" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle className="font-normal">Faster workspace loads · 60% → 75%</ItemTitle>
              </ItemContent>
              <StatusBadge status="on_track" />
            </Item>
            <Item role="listitem" size="xs">
              <ItemMedia variant="icon">
                <CheckCircle2Icon className="text-success" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle className="font-normal">Release Bot shipped v2.8.1 overnight</ItemTitle>
              </ItemContent>
              <AgentBadge />
            </Item>
          </ItemGroup>
        </section>
      </CardContent>
      <CardFooter className="justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Kbd>J</Kbd>
          <Kbd>K</Kbd>
          60-second mode
        </span>
        <Badge variant="outline">Done for today</Badge>
      </CardFooter>
    </Card>
  );
}
