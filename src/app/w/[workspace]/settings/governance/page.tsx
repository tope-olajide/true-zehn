import { ArchiveIcon, DownloadIcon, ShieldIcon, Trash2Icon, UserCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteWorkspaceForm, GovOp, RetentionForm } from "@/components/settings/governance-forms";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/time";
import { RETENTION_CHOICES, RETENTION_KINDS, RETENTION_LABELS } from "@/server/governance/rules";
import { accessReview, getRetention } from "@/server/governance/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Data and access" };

async function Governance({ params }: { params: PageProps<"/w/[workspace]/settings/governance">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  if (actor.role !== "owner" && actor.role !== "admin") notFound();
  const [people, retention] = await Promise.all([accessReview(actor), getRetention(actor)]);
  const fmt = (d: Date | null) => (d ? formatDate(d, workspace.dateFormat, workspace.timezone) : "never");
  const humans = people.filter((p) => p.memberType === "human" && p.status === "active");
  const withoutTwoFactor = humans.filter((p) => !p.twoFactor).length;
  return (
    <>
      <SectionCard title="Access review" icon={UserCheckIcon} description="Who can get in, how, and when they last did. Sign someone out everywhere or revoke all their keys in one click.">
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            {humans.length} active {humans.length === 1 ? "person" : "people"}; {withoutTwoFactor} without two-factor sign-in. People turn it on in Account.
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Person</TableHead>
                <TableHead scope="col">Role</TableHead>
                <TableHead scope="col">Two-factor</TableHead>
                <TableHead scope="col">Sessions</TableHead>
                <TableHead scope="col">Keys and tokens</TableHead>
                <TableHead scope="col">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {people.map((p) => (
                <TableRow key={p.memberId}>
                  <TableHead scope="row" className="font-normal">
                    {p.name} {p.memberType === "agent" ? <Badge variant="muted">Agent</Badge> : null} {p.status !== "active" ? <Badge variant="muted">Disabled</Badge> : null}
                  </TableHead>
                  <TableCell>{p.role.replace("_", " ")}</TableCell>
                  <TableCell>{p.memberType === "agent" ? "n/a" : p.twoFactor ? <Badge variant="success">On</Badge> : <Badge variant="muted">Off</Badge>}</TableCell>
                  <TableCell className="text-xs">
                    {p.sessions} · last {fmt(p.lastSeen)}
                  </TableCell>
                  <TableCell className="text-xs">
                    {p.keys} · last used {fmt(p.keyLastUsed)}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      {p.memberType === "human" && p.sessions ? (
                        <GovOp slug={slug} op="signout" memberId={p.memberId} confirmText={`Sign ${p.name} out on every device?`}>
                          Sign out everywhere
                        </GovOp>
                      ) : null}
                      {p.keys ? (
                        <GovOp slug={slug} op="revoke-keys" memberId={p.memberId} confirmText={`Revoke all of ${p.name}'s keys and tokens?`}>
                          Revoke keys
                        </GovOp>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-xs text-muted-foreground">
            Changes to roles and access are in the{" "}
            <Link href={`/w/${slug}/settings/audit`} className="underline underline-offset-4">
              audit log
            </Link>
            .
          </p>
        </div>
      </SectionCard>

      <SectionCard title="Export" icon={DownloadIcon} description="Everything in this workspace as one JSON file: every table, linked by ids. Secrets, tokens and password data are never included.">
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <a href={`/api/governance/export?w=${slug}`} download>
              <DownloadIcon data-icon="inline-start" />
              Export workspace (JSON)
            </a>
          </Button>
          <Button asChild size="sm" variant="outline">
            <a href={`/api/governance/audit?w=${slug}`} download>
              Audit log (CSV)
            </a>
          </Button>
        </div>
      </SectionCard>

      <SectionCard title="Retention" icon={ArchiveIcon} description="Delete old records automatically, once a day. Goals, Memory, Library and recaps are kept until someone deletes them.">
        <RetentionForm slug={slug} kinds={RETENTION_KINDS.map((k) => ({ key: k, label: RETENTION_LABELS[k] }))} values={retention as Record<string, number>} choices={RETENTION_CHOICES} />
      </SectionCard>

      <SectionCard title="Security controls" icon={ShieldIcon} description="What TrueZehn does to protect this workspace.">
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
          <li>Every record has a visibility (private, team, workspace), checked in the database and again before display, AI prompts and exports.</li>
          <li>Passwords are hashed; tokens and API keys are stored as SHA-256 hashes and shown once; integration credentials are encrypted (AES-256-GCM).</li>
          <li>Two-factor sign-in (authenticator apps and backup codes), sign-in lockout after repeated failures, and per-IP rate limits.</li>
          <li>AI runs only on the server, sees only what the reader may see, and has per-person and monthly limits set by the instance owner.</li>
          <li>Webhooks and link fetching go through an SSRF guard; inbound webhooks are signature-checked.</li>
          <li>TrueZehn is not SOC 2 certified. Single sign-on (SAML) and SCIM provisioning are planned, not available.</li>
        </ul>
      </SectionCard>

      {actor.role === "owner" ? (
        <SectionCard title="Delete workspace" icon={Trash2Icon} description="Deletes every record, team, membership, integration and share link in this workspace. Export first if you want a copy.">
          <DeleteWorkspaceForm slug={slug} />
        </SectionCard>
      ) : null}
    </>
  );
}

export default function GovernancePage(props: PageProps<"/w/[workspace]/settings/governance">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Governance params={props.params} />
    </Suspense>
  );
}
