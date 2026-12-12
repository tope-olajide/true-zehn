/** Pure helpers for nested teams (FR-003, FR-101). */
export const MAX_TEAM_DEPTH = 4;

type Node = { id: string; parentTeamId: string | null };

export type TreeNode<T extends Node> = T & { children: TreeNode<T>[]; depth: number };

/**
 * Builds a forest from a flat list. A team whose parent isn't in the list (for example a hidden
 * private parent) becomes a root, so visibility filtering never drops visible teams.
 */
export function buildTree<T extends Node>(items: T[], sortKey: (t: T) => string): TreeNode<T>[] {
  const byId = new Map<string, TreeNode<T>>(items.map((t) => [t.id, { ...t, children: [], depth: 0 }]));
  const roots: TreeNode<T>[] = [];
  for (const node of byId.values()) {
    const parent = node.parentTeamId ? byId.get(node.parentTeamId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sort = (list: TreeNode<T>[], depth: number) => {
    list.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    for (const n of list) {
      n.depth = depth;
      sort(n.children, depth + 1);
    }
  };
  sort(roots, 0);
  return roots;
}

export function flattenTree<T extends Node>(roots: TreeNode<T>[]): TreeNode<T>[] {
  const out: TreeNode<T>[] = [];
  const walk = (list: TreeNode<T>[]) => {
    for (const n of list) {
      out.push(n);
      walk(n.children);
    }
  };
  walk(roots);
  return out;
}

/** Number of ancestors of `id` (0 for a root). */
export function depthOf(all: Node[], id: string | null): number {
  const parent = new Map(all.map((t) => [t.id, t.parentTeamId]));
  let depth = 0;
  let cur = id ? parent.get(id) ?? null : null;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    depth++;
    cur = parent.get(cur) ?? null;
  }
  return depth;
}

/** Height of the subtree rooted at `id` (1 for a leaf). */
function subtreeHeight(all: Node[], id: string): number {
  const kids = all.filter((t) => t.parentTeamId === id);
  return 1 + (kids.length ? Math.max(...kids.map((k) => subtreeHeight(all, k.id))) : 0);
}

/**
 * Why `teamId` can't move under `newParentId`, or null if it can. A null teamId checks a new team.
 */
export function parentProblem(all: Node[], teamId: string | null, newParentId: string | null): string | null {
  if (!newParentId) return null;
  if (!all.some((t) => t.id === newParentId)) return "Choose a team from this workspace.";
  if (teamId) {
    if (newParentId === teamId) return "A team can't be its own parent.";
    const parent = new Map(all.map((t) => [t.id, t.parentTeamId]));
    for (let cur: string | null = newParentId; cur; cur = parent.get(cur) ?? null) {
      if (cur === teamId) return "A team can't sit inside one of its own sub-teams.";
    }
  }
  const height = teamId ? subtreeHeight(all, teamId) : 1;
  if (depthOf(all, newParentId) + 1 + height > MAX_TEAM_DEPTH) return `Teams nest up to ${MAX_TEAM_DEPTH} levels deep.`;
  return null;
}
