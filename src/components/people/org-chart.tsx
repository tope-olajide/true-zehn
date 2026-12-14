import Link from "next/link";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { buildTree, type TreeNode } from "@/server/teams/tree";

type Person = { id: string; parentTeamId: string | null; name: string; username: string | null; title: string | null; avatarKey: string | null };

function Node({ n, slug }: { n: TreeNode<Person>; slug: string }) {
  return (
    <li>
      <div className="flex items-center gap-2 py-1">
        <MemberAvatar name={n.name} avatarKey={n.avatarKey} size="sm" />
        {n.username ? (
          <Link href={`/w/${slug}/people/${n.username}`} className="font-medium underline-offset-4 hover:underline">
            {n.name}
          </Link>
        ) : (
          <span className="font-medium">{n.name}</span>
        )}
        {n.title ? <span className="text-xs text-muted-foreground">{n.title}</span> : null}
      </div>
      {n.children.length ? (
        <ul className="ml-3 border-l pl-4" aria-label={`Reports to ${n.name}`}>
          {n.children.map((c) => (
            <Node key={c.id} n={c} slug={slug} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** Org map by manager lines (FR-101): nested lists of links, so Tab and screen readers follow the structure. */
export function OrgChart({ slug, people }: { slug: string; people: { memberId: string; managerMemberId: string | null; name: string; username: string | null; title: string | null; avatarKey: string | null }[] }) {
  const roots = buildTree<Person>(
    people.map((p) => ({ id: p.memberId, parentTeamId: p.managerMemberId, name: p.name, username: p.username, title: p.title, avatarKey: p.avatarKey })),
    (p) => p.name,
  );
  return (
    <ul className="flex flex-col" aria-label="Org chart">
      {roots.map((r) => (
        <Node key={r.id} n={r} slug={slug} />
      ))}
    </ul>
  );
}
