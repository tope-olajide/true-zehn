"use client";

import { ChevronLeftIcon, ChevronRightIcon, ListIcon, SparklesIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { storySlides, type RecapSnapshot, type StorySlide } from "@/server/recaps/snapshot";

const RM = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(cb: () => void) {
  const q = window.matchMedia(RM);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
}

/**
 * Story mode (UI spec §5.12): full-screen chapters with progress, keyboard (arrows, Page keys,
 * Space, Home, End, Escape) and swipe, a chapter list, and a calmer version that turns motion off.
 * Motion is off by default when the system asks for reduced motion.
 */
export function RecapStory({ snapshot, closeHref, scrollHref }: { snapshot: RecapSnapshot; closeHref: string; scrollHref: string }) {
  const slides = useMemo(() => storySlides(snapshot), [snapshot]);
  const [i, setI] = useState(0);
  const reduced = useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(RM).matches, () => false);
  const [motionChoice, setMotion] = useState<boolean | null>(null);
  const motion = motionChoice ?? !reduced;
  const router = useRouter();
  const stage = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const go = useCallback((n: number) => setI(Math.max(0, Math.min(slides.length - 1, n))), [slides.length]);

  useEffect(() => {
    stage.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const onControl = t?.closest("button, a, input, textarea, select, [role=menu], [data-slot=popover-content]");
      if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && !onControl)) {
        e.preventDefault();
        setI((x) => Math.min(slides.length - 1, x + 1));
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        setI((x) => Math.max(0, x - 1));
      } else if (e.key === "Home") {
        e.preventDefault();
        setI(0);
      } else if (e.key === "End") {
        e.preventDefault();
        setI(slides.length - 1);
      } else if (e.key === "Escape" && !t?.closest("[data-slot=popover-content]")) router.push(closeHref);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slides.length, router, closeHref]);

  const onDown = (e: PointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? i + 1 : i - 1);
  };

  const slide = slides[i];
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground" role="dialog" aria-modal="true" aria-label={`Story: ${snapshot.title}`}>
      <div className="flex items-center gap-2 px-4 pt-3">
        <ol className="flex flex-1 gap-1" aria-label="Progress">
          {slides.map((s, n) => (
            <li key={n} className="flex-1">
              <button
                type="button"
                onClick={() => go(n)}
                aria-label={`Go to ${n + 1}: ${s.title}`}
                aria-current={n === i ? "step" : undefined}
                className="flex h-6 w-full items-center rounded outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden className={cn("block h-1.5 w-full rounded-full", n <= i ? "bg-primary" : "bg-muted")} />
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
        <span className="text-muted-foreground">
          {i + 1} / {slides.length}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          <Popover>
            <PopoverTrigger asChild>
              <Button size="sm" variant="ghost">
                <ListIcon data-icon="inline-start" />
                Chapters
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72">
              <nav aria-label="Chapters">
                <ol className="flex flex-col gap-0.5 text-sm">
                  {slides.map((s, n) => (
                    <li key={n}>
                      <button type="button" onClick={() => go(n)} aria-current={n === i ? "step" : undefined} className={cn("w-full rounded px-2 py-1 text-left hover:bg-accent", n === i && "font-medium")}>
                        {n + 1}. {s.title}
                      </button>
                    </li>
                  ))}
                </ol>
              </nav>
            </PopoverContent>
          </Popover>
          <Button size="sm" variant="ghost" aria-pressed={!motion} onClick={() => setMotion(!motion)}>
            {motion ? "Reduce motion" : "Motion off"}
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href={scrollHref}>Scroll mode</Link>
          </Button>
          <Button asChild size="icon-sm" variant="ghost">
            <Link href={closeHref} aria-label="Close story">
              <XIcon />
            </Link>
          </Button>
        </div>
      </div>

      <div
        ref={stage}
        tabIndex={-1}
        onPointerDown={onDown}
        onPointerUp={onUp}
        className="flex flex-1 touch-pan-y items-center justify-center overflow-y-auto px-6 py-6 outline-none select-none sm:px-12"
      >
        <div key={i} className={cn("w-full max-w-3xl", motion && "animate-in fade-in-0 slide-in-from-right-6 duration-300")}>
          <Slide s={slide} snapshot={snapshot} closeHref={closeHref} onRestart={() => go(0)} />
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {`Slide ${i + 1} of ${slides.length}: ${slide.title}`}
      </p>

      <div className="flex items-center justify-between gap-2 px-4 pb-4">
        <Button variant="outline" onClick={() => go(i - 1)} disabled={i === 0}>
          <ChevronLeftIcon data-icon="inline-start" />
          Previous
        </Button>
        <p className="hidden text-xs text-muted-foreground sm:block">Use the arrow keys or swipe. Esc closes.</p>
        <Button onClick={() => go(i + 1)} disabled={i === slides.length - 1}>
          Next
          <ChevronRightIcon data-icon="inline-end" />
        </Button>
      </div>
    </div>
  );
}

function Slide({ s, snapshot, closeHref, onRestart }: { s: StorySlide; snapshot: RecapSnapshot; closeHref: string; onRestart: () => void }) {
  switch (s.type) {
    case "cover":
      return (
        <div className="flex flex-col gap-4 text-center">
          <p className="text-sm tracking-wide text-muted-foreground uppercase">{snapshot.kind === "contribution" ? "Contribution record" : "Recap"}</p>
          <h2 className="font-serif text-5xl leading-tight text-balance sm:text-6xl">{s.title}</h2>
          <p className="text-muted-foreground">{s.subtitle}</p>
          <p className="text-sm text-muted-foreground">
            {snapshot.workspace} · by {snapshot.author}
          </p>
        </div>
      );
    case "numbers":
      return (
        <div className="flex flex-col gap-6">
          <h2 className="font-serif text-4xl">{s.title}</h2>
          {s.numbers.length ? (
            <div className="grid gap-6 sm:grid-cols-2">
              {s.numbers.map((n) => (
                <div key={n.key} className="flex flex-col gap-1">
                  <p className="font-serif text-7xl leading-none tabular-nums">{n.value}</p>
                  <p className="text-lg">{n.label}</p>
                  {n.change ? <p className="text-sm text-muted-foreground">{n.change}</p> : null}
                  <p className="text-xs text-muted-foreground">How this was counted: {n.definition}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground">Nothing was recorded in this period.</p>
          )}
        </div>
      );
    case "chapter":
      return (
        <div className="flex flex-col gap-4">
          <h2 className="font-serif text-4xl leading-tight text-balance">{s.title}</h2>
          <p className="text-xl leading-relaxed">{s.chapter.text}</p>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {s.chapter.author === "ai" && snapshot.model ? (
              <Badge variant="ai">
                <SparklesIcon /> AI interpretation · {snapshot.model}
              </Badge>
            ) : (
              <Badge variant="outline">Listed from records</Badge>
            )}
            {s.chapter.evidence.length ? <span>Evidence: {s.chapter.evidence.join(" · ")}</span> : null}
          </div>
        </div>
      );
    case "moments":
      return (
        <div className="flex flex-col gap-4">
          <h2 className="font-serif text-4xl">{s.title}</h2>
          <ol className="flex flex-col gap-3 border-l pl-4">
            {s.moments.map((m, n) => (
              <li key={n} className="flex flex-col">
                <span className="text-xs text-muted-foreground">
                  {m.date} · {m.kind}
                </span>
                <span className="text-lg">{m.title}</span>
              </li>
            ))}
          </ol>
        </div>
      );
    case "reflection":
      return (
        <figure className="flex flex-col gap-4">
          <h2 className="font-serif text-4xl">{s.title}</h2>
          <blockquote className="border-l-4 border-primary pl-4 text-xl leading-relaxed whitespace-pre-line">{s.text}</blockquote>
          <figcaption className="text-sm text-muted-foreground">Written by {snapshot.author}</figcaption>
        </figure>
      );
    case "end":
      return (
        <div className="flex flex-col items-center gap-4 text-center">
          <h2 className="font-serif text-5xl">{s.title}</h2>
          <p className="max-w-prose text-muted-foreground">{s.text}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" onClick={onRestart}>
              Start again
            </Button>
            <Button asChild>
              <Link href={closeHref}>Done</Link>
            </Button>
          </div>
        </div>
      );
  }
}
