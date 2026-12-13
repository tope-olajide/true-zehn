import { MessagesSquareIcon } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";
import { formatDate } from "@/lib/time";
import { can } from "@/server/authz/policy";
import { mentionParts } from "@/server/collaboration/rules";
import { loadDiscussion, mentionCandidates } from "@/server/collaboration/service";
import type { DiscussableType } from "@/server/db/schema/collaboration";
import type { Actor } from "@/server/workspaces/service";
import { CommentControls, CommentForm, ReactionBar } from "./discussion-client";

function Body({ text, known }: { text: string; known: Set<string> }) {
  return (
    <p className="text-sm whitespace-pre-line">
      {mentionParts(text, known).map((p, i) =>
        p.mention ? (
          <strong key={i} className="font-medium text-primary">
            {p.text}
          </strong>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}

/**
 * Discussion on a shared record (FR-065): reactions on the record, comments with one level of
 * replies, @mentions. Rendered only for people who can see the record; mentions are checked again
 * when posting.
 */
export async function Discussion({ actor, slug, type, id, dateFormat, timezone }: { actor: Actor; slug: string; type: DiscussableType; id: string; dateFormat: string; timezone: string }) {
  const [d, candidates] = await Promise.all([loadDiscussion(actor, type, id), mentionCandidates(actor)]);
  if (!d) return null;
  const canWrite = can(actor.role, "content.write");
  const canModerate = actor.role === "owner" || actor.role === "admin";
  const when = (t: Date) => formatDate(t, dateFormat, timezone, { withTime: true });
  const comment = (c: (typeof d.threads)[number] | (typeof d.threads)[number]["replies"][number], isTop: boolean) => (
    <article aria-label={`Comment by ${c.authorName}`} className="flex flex-col gap-1">
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{c.authorName}</span> · {when(c.createdAt)}
        {c.editedAt && !c.deletedAt ? " · edited" : ""}
      </p>
      {c.deletedAt ? <p className="text-sm text-muted-foreground italic">Comment deleted</p> : <Body text={c.body} known={new Set(c.mentions)} />}
      {!c.deletedAt ? (
        <div className="flex flex-wrap items-center gap-2">
          <ReactionBar slug={slug} targetType="comment" targetId={c.id} summaries={c.reactions} canReact={canWrite} label={`${c.authorName}'s comment`} />
          <CommentControls slug={slug} targetType={type} targetId={id} commentId={c.id} body={c.body} isTop={isTop} mine={c.mine} canModerate={canModerate} canWrite={canWrite} candidates={candidates} />
        </div>
      ) : null}
    </article>
  );
  return (
    <SectionCard title={`Discussion${d.total ? ` (${d.total})` : ""}`} icon={MessagesSquareIcon} description="Comments are seen by everyone who can see this record. People you mention are notified only if they can see it.">
      <div className="flex flex-col gap-4">
        <ReactionBar slug={slug} targetType={type} targetId={id} summaries={d.recordReactions} canReact={canWrite} label={d.target.title} />
        {d.threads.length ? (
          <ol className="flex flex-col gap-4" aria-label="Comments">
            {d.threads.map((t) => (
              <li key={t.id} className="flex flex-col gap-3">
                {comment(t, true)}
                {t.replies.length ? (
                  <ol className="ml-4 flex flex-col gap-3 border-l pl-4" aria-label={`Replies to ${t.authorName}`}>
                    {t.replies.map((r) => (
                      <li key={r.id}>{comment(r, false)}</li>
                    ))}
                  </ol>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">No comments yet.</p>
        )}
        {canWrite ? <CommentForm slug={slug} targetType={type} targetId={id} candidates={candidates} label={`Comment on ${d.target.title}`} /> : null}
      </div>
    </SectionCard>
  );
}
