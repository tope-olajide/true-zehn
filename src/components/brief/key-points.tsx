"use client";

import { FileSearchIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { EvidenceDrawer } from "./evidence-drawer";

/** Key points, each with a "View evidence" control that opens the record it cites (FR-011). */
export function KeyPoints({
  slug,
  points,
  dates,
}: {
  slug: string;
  points: { text: string; evidenceIds: string[] }[];
  dates: { format: string; timeZone: string };
}) {
  const [open, setOpen] = useState<{ id: string; text: string } | null>(null);
  if (!points.length) return null;
  return (
    <>
      <ul className="flex flex-col gap-1.5" aria-label="Key points">
        {points.map((p, i) => (
          <li key={i} className="flex items-start gap-2">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
            <span className="flex-1">{p.text}</span>
            {p.evidenceIds[0] ? (
              <Button variant="ghost" size="xs" onClick={() => setOpen({ id: p.evidenceIds[0], text: p.text })} aria-label={`View evidence for: ${p.text}`}>
                <FileSearchIcon data-icon="inline-start" />
                Evidence{p.evidenceIds.length > 1 ? ` (${p.evidenceIds.length})` : ""}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {open ? (
        <EvidenceDrawer
          slug={slug}
          activityId={open.id}
          reason={`This point cites this record: "${open.text}"`}
          open
          onOpenChange={(o) => !o && setOpen(null)}
          dates={dates}
          onResolve={() => setOpen(null)}
          allowResolve={false}
        />
      ) : null}
    </>
  );
}
