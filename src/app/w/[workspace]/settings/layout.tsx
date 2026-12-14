import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { SettingsNav, type SettingsNavItem } from "@/components/settings/settings-nav";
import { Skeleton } from "@/components/ui/skeleton";
import { can } from "@/server/authz/policy";
import { requireWorkspace } from "@/server/workspaces/context";

async function Nav({ params }: { params: LayoutProps<"/w/[workspace]/settings">["params"] }) {
  const { workspace: slug } = await params;
  const { actor } = await requireWorkspace(slug);
  const base = `/w/${slug}/settings`;
  const items: SettingsNavItem[] = [{ href: base, label: "Your profile" }, { href: `${base}/routine`, label: "Morning routine" }, { href: `${base}/notifications`, label: "Notifications" }, { href: `${base}/ai`, label: "AI model" }];
  if (can(actor.role, "workspace.update")) items.push({ href: `${base}/workspace`, label: "Workspace" }, { href: `${base}/deliveries`, label: "Delivery problems" }, { href: `${base}/governance`, label: "Data and access" });
  items.push({ href: `${base}/members`, label: "Members and roles" });
  items.push({ href: `${base}/agents`, label: "Agents" }, { href: `${base}/api`, label: "API and webhooks" });
  if (can(actor.role, "invites.create")) items.push({ href: `${base}/invites`, label: "Invites" });
  if (can(actor.role, "audit.view")) items.push({ href: `${base}/audit`, label: "Audit log" });
  return <SettingsNav items={items} />;
}

export default function SettingsLayout({ params, children }: LayoutProps<"/w/[workspace]/settings">) {
  return (
    <>
      <PageHeader title="Settings" description="Your profile here, plus workspace controls for people who manage it." />
      <div className="grid items-start gap-6 md:grid-cols-[12rem_minmax(0,1fr)]">
        <Suspense fallback={<Skeleton className="h-40 w-full" />}>
          <Nav params={params} />
        </Suspense>
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
      </div>
    </>
  );
}
