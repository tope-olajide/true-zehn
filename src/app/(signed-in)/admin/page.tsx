import { ActivityIcon, BatteryLowIcon, ExternalLinkIcon, KeyRoundIcon, UserPlusIcon } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Metadata } from "next";
import { Suspense } from "react";
import { HealthPanel, LowPowerForm, ResetLinkForm, SignupLimitsForm } from "@/components/admin/admin-panels";
import { Badge } from "@/components/ui/badge";
import { listRecentResetLinks } from "@/server/admin/reset-links";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Button } from "@/components/ui/button";
import { and, count, eq, gte } from "drizzle-orm";
import { getDb } from "@/server/db";
import { instanceSettings, user } from "@/server/db/schema";
import { utcDayStart } from "@/server/auth/rules";
import { requireOwner } from "@/server/auth/session";
import { readFlags } from "@/server/platform/flags";

export const metadata: Metadata = { title: "Instance admin", robots: { index: false } };

async function Admin() {
  await requireOwner();
  const db = getDb();
  const base = and(eq(user.instanceRole, "user"), eq(user.isJudge, false), eq(user.isDemoPersona, false), eq(user.memberType, "human"));
  const [[settings], [total], [today], flags, resetLinks] = await Promise.all([
    db.select({ limits: instanceSettings.limits }).from(instanceSettings).limit(1),
    db.select({ n: count() }).from(user).where(base),
    db.select({ n: count() }).from(user).where(and(base, gte(user.createdAt, utcDayStart(new Date())))),
    readFlags(),
    listRecentResetLinks(),
  ]);
  const now = new Date();
  const limits = settings?.limits ?? { dailySignups: 2, totalSignups: 15 };

  return (
    <>
      <PageHeader
        title="Instance admin"
        description="Owner-only controls for this TrueZehn instance: health, sign-up limits, cost controls and password resets."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href="https://app.netlify.com/teams/tope-olajide/billing" target="_blank" rel="noreferrer">
              Netlify usage
              <ExternalLinkIcon data-icon="inline-end" />
            </a>
          </Button>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <SectionCard className="lg:col-span-2" title="Platform health" icon={ActivityIcon} description="Live checks of the Netlify primitives this instance depends on.">
          <HealthPanel />
        </SectionCard>
        <SectionCard title="Public sign-ups" icon={UserPlusIcon} description="Caps protect the Free plan's 300 monthly credits.">
          <SignupLimitsForm daily={limits.dailySignups} total={limits.totalSignups} used={{ today: today.n, total: total.n }} />
        </SectionCard>
        <SectionCard title="Cost controls" icon={BatteryLowIcon} description="Turn on if credit usage passes the thresholds in the credit budget.">
          <LowPowerForm on={flags.lowPower} />
        </SectionCard>
        <SectionCard
          className="lg:col-span-2"
          title="Password reset links"
          icon={KeyRoundIcon}
          description="Accounts don't need an email, so you hand people a one-time link instead. Email resets switch on once email is configured."
        >
          <div className="flex flex-col gap-6">
            <ResetLinkForm />
            {resetLinks.length ? (
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Person</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {resetLinks.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell>
                          {l.name} {l.username ? <span className="text-muted-foreground">@{l.username}</span> : null}
                        </TableCell>
                        <TableCell>
                          <time dateTime={l.createdAt.toISOString()}>{l.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</time>
                        </TableCell>
                        <TableCell>
                          {l.usedAt ? (
                            <Badge variant="success">Used</Badge>
                          ) : l.expiresAt <= now ? (
                            <Badge variant="muted">Expired or replaced</Badge>
                          ) : (
                            <Badge variant="attention">Waiting</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : null}
          </div>
        </SectionCard>
      </div>
    </>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Admin />
    </Suspense>
  );
}
