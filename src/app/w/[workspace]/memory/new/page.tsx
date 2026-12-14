import { BrainIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MemoryForm } from "@/components/memory/memory-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { can } from "@/server/authz/policy";
import { actorToday } from "@/server/checkins/service";
import { evidenceTypes, memoryTypes, type EvidenceType, type MemoryType } from "@/server/db/schema/memory";
import { evidenceOptions, getMemory, prefillFrom } from "@/server/memory/service";
import { answerForMemory } from "@/server/ask/service";
import { memoryFormOptions } from "@/server/memory/view";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "New memory" };
const UUID = /^[0-9a-f-]{36}$/;

/** "Save as memory" lands here with ?from=<type>:<id>; "Replace" with ?supersedes=<id>. */
async function NewMemory({ params, searchParams }: { params: PageProps<"/w/[workspace]/memory/new">["params"]; searchParams: PageProps<"/w/[workspace]/memory/new">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor } = await requireWorkspace(slug);
  if (!can(actor.role, "content.write")) notFound();
  const [fromType, fromId] = typeof sp.from === "string" ? sp.from.split(":") : [];
  const from = (evidenceTypes as readonly string[]).includes(fromType) && UUID.test(fromId ?? "") ? { type: fromType as EvidenceType, id: fromId } : null;
  const supersedes = typeof sp.supersedes === "string" && UUID.test(sp.supersedes) ? await getMemory(actor, sp.supersedes).catch(() => null) : null;
  // An Ask Zehn answer (FR-054): the person reviews it here before anything is saved.
  const askId = fromType === "ask" && UUID.test(fromId ?? "") ? fromId : null;
  const [opts, evidence, prefill, answer, { today }] = await Promise.all([memoryFormOptions(actor), evidenceOptions(actor), from ? prefillFrom(actor, from.type, from.id) : Promise.resolve(null), askId ? answerForMemory(actor, askId) : Promise.resolve(null), actorToday(actor)]);
  if ((from && !prefill) || (askId && !answer)) notFound();
  const old = supersedes?.m;
  const requested = typeof sp.type === "string" && (memoryTypes as readonly string[]).includes(sp.type) ? (sp.type as MemoryType) : null;
  const type: MemoryType = old?.type ?? prefill?.memoryType ?? (answer ? "context" : null) ?? requested ?? "decision";
  return (
    <>
      <PageHeader
        title={old ? `Replace “${old.title}”` : from || answer ? "Save as memory" : "New memory"}
        description={old ? "The old record stays, marked as replaced, with a link to this one." : "Memory holds what the team decided and learned. Only what you save here becomes memory."}
      />
      <SectionCard title={old ? "New version" : "Record"} icon={BrainIcon}>
        <MemoryForm
          slug={slug}
          teams={opts.teams}
          projects={opts.projects}
          people={opts.people}
          evidence={evidence}
          d={{
            type,
            title: old?.title ?? prefill?.title ?? answer?.title ?? "",
            fields: old?.fields ?? prefill?.fields ?? (answer ? { details: answer.text } : {}),
            teamId: old?.teamId ?? prefill?.teamId ?? opts.teams[0]?.id ?? "",
            projectId: old?.projectId ?? prefill?.projectId ?? "",
            visibility: old?.visibility ?? prefill?.visibility ?? (opts.teams.length ? "team" : "workspace"),
            topics: (old?.topics ?? []).join(", "),
            decidedOn: today,
            reviewOn: "",
            ownerMemberId: actor.memberId,
            source: from ? `${from.type}:${from.id}` : undefined,
            supersedesId: old?.id,
            evidence: supersedes ? supersedes.evidence.map((e) => `${e.type}:${e.refId}`) : (answer?.evidence ?? []),
          }}
        />
      </SectionCard>
    </>
  );
}

export default function NewMemoryPage(props: PageProps<"/w/[workspace]/memory/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewMemory params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
