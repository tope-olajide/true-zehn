/**
 * Normalizes GitHub webhook payloads and REST objects into TrueZehn activity (FR-024 to FR-026).
 * Keys are stable per object and state change, so retries, duplicate deliveries and backfill
 * overlap all insert once. Raw payloads are never stored as activity.
 */
export type GhActivity = {
  key: string;
  kind: "shipped" | "progress" | "decision";
  title: string;
  body: string | null;
  url: string;
  externalId: string;
  occurredAt: Date;
  login: string;
  repo: string;
  metadata: Record<string, unknown>;
};

type User = { login?: string; type?: string } | null | undefined;
type Pr = { id: number; number: number; title: string; html_url: string; user?: User; merged_by?: User; created_at: string; merged_at?: string | null; closed_at?: string | null; draft?: boolean; body?: string | null };
type Issue = { id: number; number: number; title: string; html_url: string; user?: User; closed_by?: User; closed_at?: string | null; pull_request?: unknown; state_reason?: string | null };
type Release = { id: number; tag_name: string; name?: string | null; html_url: string; author?: User; published_at?: string | null; draft?: boolean; prerelease?: boolean };

const clip = (s: string | null | undefined, n: number) => (s ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : null);
const login = (u: User) => u?.login ?? "ghost";
const isBot = (u: User) => u?.type === "Bot" || /\[bot\]$/.test(u?.login ?? "");

export function fromPullRequest(pr: Pr, repo: string): GhActivity[] {
  const out: GhActivity[] = [];
  if (isBot(pr.user)) return out; // dependency bots are noise, not team work
  if (!pr.draft) {
    out.push({
      key: `github:pr:${pr.id}:opened`,
      kind: "progress",
      title: clip(`Opened PR #${pr.number}: ${pr.title}`, 160)!,
      body: clip(pr.body, 1000),
      url: pr.html_url,
      externalId: String(pr.id),
      occurredAt: new Date(pr.created_at),
      login: login(pr.user),
      repo,
      metadata: { repo, number: pr.number, githubLogin: login(pr.user) },
    });
  }
  if (pr.merged_at) {
    out.push({
      key: `github:pr:${pr.id}:merged`,
      kind: "shipped",
      title: clip(`Merged PR #${pr.number}: ${pr.title}`, 160)!,
      body: null,
      url: pr.html_url,
      externalId: String(pr.id),
      occurredAt: new Date(pr.merged_at),
      login: login(pr.user),
      repo,
      metadata: { repo, number: pr.number, githubLogin: login(pr.user), mergedBy: pr.merged_by?.login ?? null },
    });
  }
  return out;
}

export function fromIssue(issue: Issue, repo: string): GhActivity[] {
  if (issue.pull_request || !issue.closed_at || issue.state_reason === "not_planned" || isBot(issue.closed_by ?? issue.user)) return [];
  const who = issue.closed_by?.login ?? login(issue.user);
  return [
    {
      key: `github:issue:${issue.id}:closed`,
      kind: "progress",
      title: clip(`Closed issue #${issue.number}: ${issue.title}`, 160)!,
      body: null,
      url: issue.html_url,
      externalId: String(issue.id),
      occurredAt: new Date(issue.closed_at),
      login: who,
      repo,
      metadata: { repo, number: issue.number, githubLogin: who },
    },
  ];
}

export function fromRelease(r: Release, repo: string): GhActivity[] {
  if (r.draft || !r.published_at) return [];
  return [
    {
      key: `github:release:${r.id}`,
      kind: "shipped",
      title: clip(`Released ${r.name || r.tag_name}${r.prerelease ? " (pre-release)" : ""} in ${repo.split("/")[1] ?? repo}`, 160)!,
      body: null,
      url: r.html_url,
      externalId: String(r.id),
      occurredAt: new Date(r.published_at),
      login: login(r.author),
      repo,
      metadata: { repo, tag: r.tag_name, githubLogin: login(r.author) },
    },
  ];
}

/** Webhook event → activity. Unhandled events and actions return nothing. */
export function fromWebhook(event: string, payload: Record<string, unknown>): GhActivity[] {
  const repo = (payload.repository as { full_name?: string } | undefined)?.full_name ?? "unknown/unknown";
  const action = payload.action as string | undefined;
  if (event === "pull_request" && payload.pull_request) {
    const pr = payload.pull_request as Pr;
    if (action === "opened" || action === "ready_for_review") return fromPullRequest({ ...pr, merged_at: null }, repo);
    if (action === "closed" && pr.merged_at) return fromPullRequest(pr, repo).filter((a) => a.kind === "shipped");
    return [];
  }
  if (event === "issues" && action === "closed" && payload.issue) return fromIssue({ ...(payload.issue as Issue), closed_by: (payload.sender as User) ?? undefined }, repo);
  if (event === "release" && action === "published" && payload.release) return fromRelease(payload.release as Release, repo);
  return [];
}

export const APP_PERMISSIONS = { metadata: "read", pull_requests: "read", issues: "read", contents: "read" } as const;
export const APP_EVENTS = ["pull_request", "issues", "release"] as const;

/** GitHub App manifest (manifest flow): read-only permissions, webhooks to this deploy. */
export function buildManifest(origin: string, name: string) {
  return {
    name,
    url: origin,
    hook_attributes: { url: `${origin}/api/webhooks/github`, active: true },
    redirect_url: `${origin}/api/integrations/github/manifest`,
    setup_url: `${origin}/api/integrations/github/setup`,
    setup_on_update: true,
    public: false,
    default_permissions: APP_PERMISSIONS,
    default_events: [...APP_EVENTS],
  };
}
