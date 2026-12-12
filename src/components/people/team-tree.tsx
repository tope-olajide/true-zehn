import { LockIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { TeamSummary } from "@/server/teams/service";
import type { TreeNode } from "@/server/teams/tree";

type Node = TreeNode<TeamSummary>;

function TeamItem({ node, slug }: { node: Node; slug: string }) {
  return (
    <li>
      <div className="flex flex-wrap items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent/50">
        <UsersIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <Link href={`/w/${slug}/people/teams/${node.slug}`} className="font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          {node.name}
        </Link>
        {node.visibility === "private" ? (
          <Badge variant="outline">
            <LockIcon data-icon="inline-start" aria-hidden />
            Private
          </Badge>
        ) : null}
        {node.myRole === "lead" ? <Badge variant="secondary">You lead</Badge> : node.myRole ? <Badge variant="muted">Member</Badge> : null}
        <span className="text-xs text-muted-foreground">
          {node.memberCount} {node.memberCount === 1 ? "person" : "people"}
        </span>
      </div>
      {node.children.length ? (
        <ul className="ml-4 border-l pl-3" aria-label={`Teams in ${node.name}`}>
          {node.children.map((c) => (
            <TeamItem key={c.id} node={c} slug={slug} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** Nested team list. Plain links in nested lists, so Tab and screen readers follow the hierarchy. */
export function TeamTree({ roots, slug }: { roots: Node[]; slug: string }) {
  return (
    <ul className="flex flex-col gap-0.5" aria-label="Teams">
      {roots.map((n) => (
        <TeamItem key={n.id} node={n} slug={slug} />
      ))}
    </ul>
  );
}

/** "Engineering / Platform" labels for parent pickers, in tree order. */
export function parentOptions(flat: Node[]): { id: string; label: string }[] {
  const byId = new Map(flat.map((n) => [n.id, n]));
  return flat.map((n) => {
    const names = [n.name];
    let p = n.parentTeamId ? byId.get(n.parentTeamId) : undefined;
    while (p) {
      names.unshift(p.name);
      p = p.parentTeamId ? byId.get(p.parentTeamId) : undefined;
    }
    return { id: n.id, label: names.join(" / ") };
  });
}
