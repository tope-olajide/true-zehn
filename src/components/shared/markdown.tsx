import { Fragment } from "react";
import { parseMarkdown, type Inline } from "@/lib/markdown";

function Inlines({ c }: { c: Inline[] }) {
  return (
    <>
      {c.map((n, i) => {
        switch (n.t) {
          case "text":
            return <Fragment key={i}>{n.v}</Fragment>;
          case "b":
            return (
              <strong key={i}>
                <Inlines c={n.c} />
              </strong>
            );
          case "i":
            return (
              <em key={i}>
                <Inlines c={n.c} />
              </em>
            );
          case "code":
            return (
              <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
                {n.v}
              </code>
            );
          case "a": {
            const external = !n.href.startsWith("/");
            return (
              <a key={i} href={n.href} className="font-medium text-primary underline underline-offset-4" {...(external ? { target: "_blank", rel: "noreferrer noopener nofollow" } : {})}>
                <Inlines c={n.c} />
              </a>
            );
          }
          case "img":
            // eslint-disable-next-line @next/next/no-img-element -- user-uploaded images served from Blobs at a fixed path
            return <img key={i} src={n.src} alt={n.alt} loading="lazy" className="my-2 max-h-96 max-w-full rounded-md border" />;
        }
      })}
    </>
  );
}

/** Renders the safe Markdown subset from src/lib/markdown.ts as React elements (no raw HTML). */
export function Markdown({ text, className }: { text: string; className?: string }) {
  const blocks = parseMarkdown(text);
  return (
    <div className={className ?? "flex flex-col gap-3 text-sm leading-relaxed"}>
      {blocks.map((b, i) => {
        if (b.t === "h") {
          const H = (`h${b.level}` as "h2" | "h3" | "h4");
          return (
            <H key={i} className="font-semibold">
              <Inlines c={b.c} />
            </H>
          );
        }
        if (b.t === "p")
          return (
            <p key={i}>
              <Inlines c={b.c} />
            </p>
          );
        if (b.t === "quote")
          return (
            <blockquote key={i} className="border-l-2 pl-3 text-muted-foreground">
              <Inlines c={b.c} />
            </blockquote>
          );
        if (b.t === "pre")
          return (
            <pre key={i} className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">
              {b.v}
            </pre>
          );
        const L = b.t;
        return (
          <L key={i} className={L === "ul" ? "list-disc pl-5" : "list-decimal pl-5"}>
            {b.items.map((it, j) => (
              <li key={j}>
                <Inlines c={it} />
              </li>
            ))}
          </L>
        );
      })}
    </div>
  );
}
