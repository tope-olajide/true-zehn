import { BrainIcon } from "lucide-react";
import Link from "next/link";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import type { EvidenceType } from "@/server/db/schema/memory";
import { TYPE_LABELS } from "@/server/memory/rules";
import { memoriesForRecord } from "@/server/memory/service";
import type { Actor } from "@/server/workspaces/service";

/** "Save as memory" (explicit conversion) plus the memories that already cite this record. */
export async function RememberedIn({ actor, slug, type, id, canWrite }: { actor: Actor; slug: string; type: EvidenceType; id: string; canWrite: boolean }) {
  const memories = await memoriesForRecord(actor, type, id);
  if (!canWrite && !memories.length) return null;
  return (
    <SectionCard
      title="Memory"
      icon={BrainIcon}
      action={
        canWrite ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`/w/${slug}/memory/new?from=${type}:${id}`}>Save as memory</Link>
          </Button>
        ) : undefined
      }
    >
      {memories.length ? (
        <ul className="flex flex-col gap-1 text-sm">
          {memories.map((m) => (
            <li key={m.id}>
              <Link href={`/w/${slug}/memory/${m.id}`} className="underline-offset-4 hover:underline">
                {m.title}
              </Link>{" "}
              <span className="text-xs text-muted-foreground">
                {TYPE_LABELS[m.type]}
                {m.status === "superseded" ? " · replaced" : m.status === "archived" ? " · archived" : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Not in Memory. Nothing is saved there unless someone chooses to.</p>
      )}
    </SectionCard>
  );
}
