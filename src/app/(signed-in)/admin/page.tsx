import { ActivityIcon, BatteryLowIcon, ExternalLinkIcon, UserPlusIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { HealthPanel, LowPowerForm, SignupLimitsForm } from "@/components/admin/admin-panels";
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
  const [[settings], [total], [today], flags] = await Promise.all([
    db.select({ limits: instanceSettings.limits }).from(instanceSettings).limit(1),
    db.select({ n: count() }).from(user).where(base),
    db.select({ n: count() }).from(user).where(and(base, gte(user.createdAt, utcDayStart(new Date())))),
    readFlags(),
  ]);
  const limits = settings?.limits ?? { dailySignups: 2, totalSignups: 15 };

  return (
    <>
      <PageHeader
        title="Instance admin"
        description="Owner-only controls for this TrueZehn instance. Judge access and integrations join this page in later releases."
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
