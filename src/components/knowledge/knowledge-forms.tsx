"use client";

import { LightbulbIcon, SparklesIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useTransition } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { dismissDiscoveryAction, generatePackAction, optinAction, type KState } from "@/server/knowledge/actions";

export type DiscoveryCardData = { key: string; text: string; model: string | null; records: { type: string; id: string; title: string; href: string }[] };

/** Morning Brief discovery: a heads-up with its evidence, dismissible for good (FR-053). */
export function DiscoveryCard({ slug, d }: { slug: string; d: DiscoveryCardData }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <li className="flex items-start gap-3 rounded-lg border border-info/30 bg-info/5 p-3">
      <LightbulbIcon className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm">{d.text}</p>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {d.model ? <Badge variant="ai">Phrased by AI</Badge> : null}
          <span>Evidence:</span>
          {d.records.map((r) => (
            <Link key={r.id} href={r.href} className="underline underline-offset-4">
              {r.title}
            </Link>
          ))}
        </p>
      </div>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Dismiss this suggestion"
        disabled={busy}
        onClick={() =>
          start(async () => {
            await dismissDiscoveryAction(slug, d.key);
            router.refresh();
          })
        }
      >
        <XIcon />
      </Button>
    </li>
  );
}

export function OptinForm({ slug, on, skills }: { slug: string; on: boolean; skills: string[] }) {
  const [state, action] = useActionState<KState, FormData>(optinAction, {});
  const router = useRouter();
  const last = useRef<KState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Saved");
      router.refresh();
    } else if (state.error) toast.error(state.error);
  }, [state, router]);
  return (
    <form action={action} className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <TextField name="skills" label="What people can ask you about (comma separated)" placeholder="postgres, onboarding, pricing" defaultValue={skills.join(", ")} description="Topics from Library items and memories you've shared are added automatically. Private items never count." />
      <div className="flex flex-wrap gap-2">
        <PendingButton size="sm">{on ? "Save" : "Join the expertise map"}</PendingButton>
        {on ? (
          <Button type="submit" name="op" value="off" size="sm" variant="ghost">
            Leave the map
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function PackButton({ slug, teamId, label }: { slug: string; teamId: string | null; label: string }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={() =>
        start(async () => {
          const r = await generatePackAction(slug, teamId);
          toast[r.ok ? "success" : "info"](r.message);
          router.refresh();
        })
      }
    >
      {busy ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}
      {busy ? "Building…" : label}
    </Button>
  );
}
