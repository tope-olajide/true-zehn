"use client";

import { CheckIcon, SparklesIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { decideSuggestionAction, generateStoryAction, suggestLinksAction } from "@/server/goals/ai-actions";

export function StoryButton({ slug, goalId, label }: { slug: string; goalId: string; label: string }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={() =>
        start(async () => {
          const r = await generateStoryAction(slug, goalId);
          toast[r.ok ? "success" : "error"](r.message);
          router.refresh();
        })
      }
    >
      {busy ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}
      {busy ? "Writing…" : label}
    </Button>
  );
}

export function SuggestLinksButton({ slug, goalId }: { slug: string; goalId: string }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={() =>
        start(async () => {
          const r = await suggestLinksAction(slug, goalId);
          toast[r.ok ? "success" : "info"](r.message);
          router.refresh();
        })
      }
    >
      {busy ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}
      {busy ? "Looking…" : "Suggest links"}
    </Button>
  );
}

/** Confirm or dismiss one suggested link. Nothing is linked until a person confirms. */
export function SuggestionButtons({ slug, goalId, activityId, title }: { slug: string; goalId: string; activityId: string; title: string }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  const decide = (confirm: boolean) =>
    start(async () => {
      const r = await decideSuggestionAction(slug, goalId, activityId, confirm);
      if (!r.ok) toast.error(r.message);
      router.refresh();
    });
  return (
    <span className="flex gap-1">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(true)}>
        <CheckIcon data-icon="inline-start" />
        Confirm<span className="sr-only"> link to {title}</span>
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide(false)}>
        <XIcon data-icon="inline-start" />
        Dismiss<span className="sr-only"> {title}</span>
      </Button>
    </span>
  );
}
