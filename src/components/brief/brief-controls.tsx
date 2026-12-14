"use client";

import { PauseIcon, PlayIcon, RefreshCwIcon, SquareIcon, TimerIcon, Volume2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";

const noSubscribe = () => () => {};
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { generateBriefAction, markBriefAction } from "@/server/brief/actions";

/**
 * Regenerate (FR-010). With `auto`, it also runs once on the first visit of the day, when no
 * saved brief exists yet. Unchanged input never costs an AI call (the server checks).
 */
export function RegenerateButton({ slug, scopeKey, auto }: { slug: string; scopeKey: string; auto: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const ran = useRef(false);
  const run = useCallback(
    (quiet: boolean) =>
      start(async () => {
        const r = await generateBriefAction(slug, scopeKey);
        if (!quiet || r.status !== "generated") {
          if (r.status === "generated") toast.success("Brief updated");
          else if (r.message) toast.info(r.message);
        }
        router.refresh();
      }),
    [slug, scopeKey, router],
  );
  useEffect(() => {
    if (auto && !ran.current) {
      ran.current = true;
      run(true);
    }
  }, [auto, run]);
  return (
    <Button variant="outline" size="sm" onClick={() => run(false)} disabled={pending}>
      {pending ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
      {pending ? "Writing your brief…" : "Regenerate"}
    </Button>
  );
}

/** Marks today's saved brief viewed once (drives "Since you were away" and reminders later). */
export function MarkViewed({ slug, scopeKey, date }: { slug: string; scopeKey: string; date: string }) {
  useEffect(() => {
    void markBriefAction(slug, scopeKey, date, "viewed");
  }, [slug, scopeKey, date]);
  return null;
}

export type ModeItem = { id: string; section: string; kind: string; title: string; meta: string; reason: string };

/** 60-second mode (FR-095): one item at a time with J/K or arrow keys; Done for today marks the brief read. */
export function SixtySecondMode({ slug, scopeKey, date, headline, items }: { slug: string; scopeKey: string; date: string; headline: string; items: ModeItem[] }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const total = items.length;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "j" || e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        setI((x) => Math.min(total, x + 1));
      } else if (e.key === "k" || e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        setI((x) => Math.max(0, x - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, total]);
  const done = i >= total;
  const item = items[i];
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => (setI(0), setOpen(true))} disabled={!total}>
        <TimerIcon data-icon="inline-start" />
        60-second mode
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>60-second brief</DialogTitle>
            <DialogDescription>{headline}</DialogDescription>
          </DialogHeader>
          <Progress value={total ? (Math.min(i, total) / total) * 100 : 100} aria-label={`Item ${Math.min(i + 1, total)} of ${total}`} />
          <div className="min-h-32" aria-live="polite">
            {done ? (
              <p className="py-6 text-center text-lg font-medium">That&apos;s everything. Nice start.</p>
            ) : item ? (
              <div className="flex flex-col gap-2 py-2">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {item.section} · {i + 1} of {total}
                </p>
                <p className="text-lg font-semibold">{item.title}</p>
                <p className="text-sm text-muted-foreground">{item.meta}</p>
                <p className="text-sm">{item.reason}</p>
              </div>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            <Kbd>J</Kbd> or <Kbd>→</Kbd> next, <Kbd>K</Kbd> or <Kbd>←</Kbd> back
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0}>
              Back
            </Button>
            {done ? (
              <Button
                onClick={async () => {
                  await markBriefAction(slug, scopeKey, date, "done");
                  toast.success("Done for today");
                  setOpen(false);
                }}
              >
                Done for today
              </Button>
            ) : (
              <Button onClick={() => setI((x) => x + 1)}>Next</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Listen (FR-095): reads the brief aloud with the browser's own speech engine. No external calls. */
export function ListenControl({ text }: { text: string }) {
  const supported = useSyncExternalStore(noSubscribe, () => "speechSynthesis" in window, () => false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voice, setVoice] = useState("");
  const [state, setState] = useState<"idle" | "playing" | "paused">("idle");
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en")));
    const t = setTimeout(load, 0); // some browsers have voices ready immediately, others fire voiceschanged
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => {
      clearTimeout(t);
      window.speechSynthesis.removeEventListener("voiceschanged", load);
      window.speechSynthesis.cancel();
    };
  }, []);
  if (!supported) return null;
  const play = () => {
    const s = window.speechSynthesis;
    if (state === "paused") {
      s.resume();
      setState("playing");
      return;
    }
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = voices.find((x) => x.name === voice);
    if (v) u.voice = v;
    u.onend = () => setState("idle");
    s.speak(u);
    setState("playing");
  };
  return (
    <div className="flex items-center gap-1">
      {state === "playing" ? (
        <Button variant="outline" size="sm" onClick={() => (window.speechSynthesis.pause(), setState("paused"))}>
          <PauseIcon data-icon="inline-start" />
          Pause
        </Button>
      ) : (
        <Button variant="outline" size="sm" onClick={play}>
          {state === "paused" ? <PlayIcon data-icon="inline-start" /> : <Volume2Icon data-icon="inline-start" />}
          {state === "paused" ? "Resume" : "Listen"}
        </Button>
      )}
      {state !== "idle" ? (
        <Button variant="ghost" size="icon-sm" aria-label="Stop" onClick={() => (window.speechSynthesis.cancel(), setState("idle"))}>
          <SquareIcon />
        </Button>
      ) : null}
      {voices.length > 1 ? (
        <NativeSelect size="sm" aria-label="Voice" value={voice} onChange={(e) => setVoice(e.currentTarget.value)} className="max-w-40">
          <NativeSelectOption value="">Default voice</NativeSelectOption>
          {voices.map((v) => (
            <NativeSelectOption key={v.name} value={v.name}>
              {v.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ) : null}
    </div>
  );
}
