"use client";

import { BookmarkIcon, BrainIcon, FilterIcon, RepeatIcon, SendHorizonalIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { setSavedAction } from "@/server/ask/actions";

export type ChatSource = { ref: string; type: string; title: string | null; date: string; href: string | null };
export type ChatMessage = { id: string | null; role: "user" | "assistant"; text: string; status?: string | null; sources: ChatSource[]; coverage?: string | null; model?: string | null; note?: string | null; saved?: boolean };

const TYPE_LABEL: Record<string, string> = { activity: "Work", checkin: "Check-in", goal: "Goal", goal_update: "Goal update", learning: "Library", memory: "Memory" };

/** Answer text with [S1] citations turned into links to the cited record (FR-050). */
function Cited({ text, sources }: { text: string; sources: ChatSource[] }) {
  const byRef = new Map(sources.map((s) => [s.ref, s]));
  const parts = text.split(/(\[S\d{1,2}\])/g);
  return (
    <div className="text-sm leading-relaxed whitespace-pre-line">
      {parts.map((p, i) => {
        const m = /^\[(S\d{1,2})\]$/.exec(p);
        if (!m) return <Fragment key={i}>{p}</Fragment>;
        const s = byRef.get(m[1]);
        if (!s?.href) return <sup key={i} className="text-muted-foreground">[{m[1].slice(1)}]</sup>;
        return (
          <Link key={i} href={s.href} className="mx-0.5 inline-flex -translate-y-0.5 items-center rounded bg-primary/10 px-1 text-[0.7rem] font-medium text-primary hover:underline" title={`${s.title} (${s.date})`}>
            {m[1].slice(1)}
            <span className="sr-only">: source {s.title}</span>
          </Link>
        );
      })}
    </div>
  );
}

function SourcesList({ sources, cited }: { sources: ChatSource[]; cited?: Set<string> }) {
  if (!sources.length) return null;
  return (
    <ol className="flex flex-col gap-1.5" aria-label="Sources">
      {sources.map((s) => (
        <li key={s.ref} className="flex items-start gap-2 text-xs">
          <span className={`mt-0.5 rounded px-1 font-medium ${cited?.has(s.ref) ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{s.ref.slice(1)}</span>
          <span className="flex-1">
            {s.href && s.title ? (
              <Link href={s.href} className="underline-offset-4 hover:underline">
                {s.title}
              </Link>
            ) : (
              <span className="text-muted-foreground">A record you can no longer see</span>
            )}
            <span className="block text-muted-foreground">
              {TYPE_LABEL[s.type] ?? s.type} · {s.date}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function AnswerActions({ slug, m, question }: { slug: string; m: ChatMessage; question?: string }) {
  const [saved, setSaved] = useState(Boolean(m.saved));
  const [busy, start] = useTransition();
  if (!m.id) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        aria-pressed={saved}
        onClick={() =>
          start(async () => {
            const r = await setSavedAction(slug, m.id!, !saved);
            if (r.ok) setSaved(!saved);
            toast[r.ok ? "success" : "error"](r.message);
          })
        }
      >
        <BookmarkIcon data-icon="inline-start" className={saved ? "fill-current" : undefined} />
        {saved ? "Saved" : "Save answer"}
      </Button>
      {m.status === "answered" ? (
        <Button asChild size="sm" variant="ghost">
          <Link href={`/w/${slug}/memory/new?from=ask:${m.id}`}>
            <BrainIcon data-icon="inline-start" />
            Save as memory
          </Link>
        </Button>
      ) : null}
      {question ? (
        <Button asChild size="sm" variant="ghost">
          <Link href={`/w/${slug}/questions/new?q=${encodeURIComponent(question)}`}>
            <RepeatIcon data-icon="inline-start" />
            Ask this regularly
          </Link>
        </Button>
      ) : null}
    </div>
  );
}

const SUGGESTIONS = ["What did we decide this month?", "What shipped last week?", "What's blocking the team?", "What have we learned about onboarding?"];

export function AskChat({ slug, conversationId: initialId, initial, teams, projects }: { slug: string; conversationId: string | null; initial: ChatMessage[]; teams: { id: string; name: string }[]; projects: { id: string; name: string }[] }) {
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [conversationId, setConversationId] = useState(initialId);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({ from: "", to: "", teamId: "", projectId: "", actorType: "", types: "" });
  const router = useRouter();
  const endRef = useRef<HTMLDivElement>(null);

  const ask = async (q: string) => {
    const text = q.trim();
    if (text.length < 3 || busy) return;
    setBusy(true);
    setQuestion("");
    setMessages((ms) => [...ms, { id: null, role: "user", text, sources: [] }, { id: null, role: "assistant", text: "", sources: [], status: "streaming" }]);
    const patch = (fn: (m: ChatMessage) => ChatMessage) => setMessages((ms) => [...ms.slice(0, -1), fn(ms[ms.length - 1])]);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace: slug,
          question: text,
          conversationId,
          filters: {
            from: filters.from || null,
            to: filters.to || null,
            teamId: filters.teamId || null,
            projectId: filters.projectId || null,
            actorType: filters.actorType || null,
            types: filters.types ? filters.types.split(",") : [],
          },
        }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: "Something went wrong." }));
        patch((m) => ({ ...m, text: err.error ?? "Something went wrong.", status: "error" }));
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "meta") {
            if (!conversationId) {
              setConversationId(ev.conversationId);
              window.history.replaceState(null, "", `/w/${slug}/ask/${ev.conversationId}`);
            }
            patch((m) => ({ ...m, sources: ev.sources, coverage: ev.coverage }));
          } else if (ev.type === "delta") patch((m) => ({ ...m, text: m.text + ev.text }));
          else if (ev.type === "done") patch((m) => ({ ...m, id: ev.messageId, text: ev.text, status: ev.status, model: ev.model, note: ev.note }));
          else if (ev.type === "error") patch((m) => ({ ...m, text: ev.error, status: "error" }));
        }
        endRef.current?.scrollIntoView({ block: "end" });
      }
    } catch {
      patch((m) => ({ ...m, text: "Couldn't reach TrueZehn. Check your connection.", status: "error" }));
    } finally {
      setBusy(false);
      router.refresh();
    }
  };

  const set = (k: keyof typeof filters) => (v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const activeFilters = Object.values(filters).filter(Boolean).length;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {!messages.length ? (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <p className="flex items-center gap-2 text-sm font-medium">
            <SparklesIcon className="size-4 text-primary" aria-hidden />
            Ask about your team&apos;s work. Answers cite the records they come from, and only use what you can see.
          </p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <Button key={s} size="sm" variant="outline" onClick={() => ask(s)} disabled={busy}>
                {s}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      <ol className="flex flex-col gap-4" aria-label="Conversation" aria-live="polite">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <li key={i} className="self-end rounded-lg bg-primary/10 px-3 py-2 text-sm">
              {m.text}
            </li>
          ) : (
            <li key={i} className="grid gap-4 rounded-lg border p-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
              <div className="flex min-w-0 flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {m.status === "streaming" && !m.text ? (
                    <span className="flex items-center gap-1.5">
                      <Spinner className="size-3" /> Searching your workspace…
                    </span>
                  ) : null}
                  {m.model ? (
                    <Badge variant="ai">
                      <SparklesIcon /> AI-written · {m.model}
                    </Badge>
                  ) : m.status && m.status !== "streaming" && m.status !== "error" ? (
                    <Badge variant="outline">From search</Badge>
                  ) : null}
                  {m.status === "insufficient" ? <Badge variant="muted">Not enough evidence</Badge> : null}
                  {m.status === "unverified" && m.model ? <Badge variant="attention">Partly unverified</Badge> : null}
                </div>
                {m.text ? <Cited text={m.text} sources={m.sources} /> : null}
                {m.note ? (
                  <Alert>
                    <AlertDescription>{m.note}</AlertDescription>
                  </Alert>
                ) : null}
                {m.coverage ? <p className="text-xs text-muted-foreground">{m.coverage}</p> : null}
                {m.status !== "streaming" ? <AnswerActions slug={slug} m={m} question={messages[i - 1]?.role === "user" ? messages[i - 1].text : undefined} /> : null}
              </div>
              <aside aria-label="Sources for this answer" className="flex flex-col gap-2 border-t pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
                <p className="text-xs font-medium text-muted-foreground">Sources</p>
                {m.sources.length ? <SourcesList sources={m.sources} cited={new Set([...m.text.matchAll(/\[(S\d{1,2})\]/g)].map((x) => x[1]))} /> : <p className="text-xs text-muted-foreground">{m.status === "streaming" ? "…" : "None"}</p>}
              </aside>
            </li>
          ),
        )}
      </ol>
      <div ref={endRef} />
      <form
        className="sticky bottom-2 flex flex-col gap-2 rounded-lg border bg-background/95 p-3 shadow-sm backdrop-blur"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask Zehn
        </label>
        <Textarea
          id="ask-input"
          rows={2}
          maxLength={1000}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void ask(question);
            }
          }}
          placeholder={messages.length ? "Ask a follow-up…" : "e.g. Why did we choose Postgres for search?"}
        />
        {showFilters ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="f-from">From</FieldLabel>
              <Input id="f-from" type="date" value={filters.from} onChange={(e) => set("from")(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="f-to">To</FieldLabel>
              <Input id="f-to" type="date" value={filters.to} onChange={(e) => set("to")(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="f-types">Look in</FieldLabel>
              <NativeSelect id="f-types" value={filters.types} onChange={(e) => set("types")(e.target.value)}>
                <NativeSelectOption value="">Everything</NativeSelectOption>
                <NativeSelectOption value="activity">Work</NativeSelectOption>
                <NativeSelectOption value="activity,memory">Decisions and memory</NativeSelectOption>
                <NativeSelectOption value="checkin">Check-ins</NativeSelectOption>
                <NativeSelectOption value="goal,goal_update">Goals</NativeSelectOption>
                <NativeSelectOption value="learning">Library</NativeSelectOption>
                <NativeSelectOption value="memory">Memory</NativeSelectOption>
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="f-team">Team</FieldLabel>
              <NativeSelect id="f-team" value={filters.teamId} onChange={(e) => set("teamId")(e.target.value)}>
                <NativeSelectOption value="">Any team</NativeSelectOption>
                {teams.map((t) => (
                  <NativeSelectOption key={t.id} value={t.id}>
                    {t.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="f-project">Project</FieldLabel>
              <NativeSelect id="f-project" value={filters.projectId} onChange={(e) => set("projectId")(e.target.value)}>
                <NativeSelectOption value="">Any project</NativeSelectOption>
                {projects.map((p) => (
                  <NativeSelectOption key={p.id} value={p.id}>
                    {p.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="f-who">By</FieldLabel>
              <NativeSelect id="f-who" value={filters.actorType} onChange={(e) => set("actorType")(e.target.value)}>
                <NativeSelectOption value="">People and agents</NativeSelectOption>
                <NativeSelectOption value="human">People</NativeSelectOption>
                <NativeSelectOption value="agent">Agents</NativeSelectOption>
              </NativeSelect>
            </Field>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <Button type="button" size="sm" variant="ghost" aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}>
            <FilterIcon data-icon="inline-start" />
            Filters{activeFilters ? ` (${activeFilters})` : ""}
          </Button>
          <Button type="submit" size="sm" disabled={busy || question.trim().length < 3}>
            {busy ? <Spinner data-icon="inline-start" /> : <SendHorizonalIcon data-icon="inline-start" />}
            Ask
          </Button>
        </div>
      </form>
    </div>
  );
}
