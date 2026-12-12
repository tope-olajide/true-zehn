import { Globe2Icon, LinkIcon, KeyRoundIcon, LayersIcon, ShieldIcon, SunriseIcon, UserRoundIcon, UsersIcon } from "lucide-react";
import { RoleBadge } from "@/components/shared/role-badge";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Home" };

async function Home({ params }: { params: PageProps<"/w/[workspace]">["params"] }) {
  const { workspace: slug } = await params;
  const { user, workspace } = await requireWorkspace(slug);
  const firstName = user.name.split(/\s+/)[0];

  return (
    <>
      <PageHeader
        title={`Welcome, ${firstName}`}
        description={`${workspace.name} is ready. Each part of TrueZehn appears in the sidebar as it opens for this workspace.`}
      />
      {!workspace.onboardedAt ? (
        <Item variant="outline" className="border-primary/40 bg-primary/5">
          <ItemMedia variant="icon">
            <SunriseIcon />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>Finish setting up</ItemTitle>
            <ItemDescription>A few quick steps: your team, your role, and your working hours.</ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button asChild size="sm">
              <Link href={`/w/${workspace.slug}/onboarding`}>Continue setup</Link>
            </Button>
          </ItemActions>
        </Item>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="This workspace" icon={LayersIcon}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
            <dt className="flex items-center gap-2 text-muted-foreground">
              <Globe2Icon className="size-4" aria-hidden /> Time zone
            </dt>
            <dd>{workspace.timezone}</dd>
            <dt className="flex items-center gap-2 text-muted-foreground">
              <ShieldIcon className="size-4" aria-hidden /> Your role
            </dt>
            <dd>
              <RoleBadge role={workspace.role} />
            </dd>
            <dt className="flex items-center gap-2 text-muted-foreground">
              <LinkIcon className="size-4" aria-hidden /> Address
            </dt>
            <dd className="font-mono text-xs break-all">/w/{workspace.slug}</dd>
          </dl>
        </SectionCard>
        <SectionCard title="Your account" icon={UserRoundIcon} description={`Signed in as @${user.username}.`}>
          <ItemGroup className="gap-2">
            <Item role="listitem" variant="outline" size="sm">
              <ItemMedia variant="icon">
                <UsersIcon />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>Teams & People</ItemTitle>
                <ItemDescription>See who&apos;s here, join teams, invite teammates.</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/w/${workspace.slug}/people`}>Open</Link>
                </Button>
              </ItemActions>
            </Item>
            <Item role="listitem" variant="outline" size="sm">
              <ItemMedia variant="icon">
                <UserRoundIcon />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>Your profile here</ItemTitle>
                <ItemDescription>Photo, title, time zone and working hours for this workspace.</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/w/${workspace.slug}/settings`}>Edit</Link>
                </Button>
              </ItemActions>
            </Item>
            <Item role="listitem" variant="outline" size="sm">
              <ItemMedia variant="icon">
                <KeyRoundIcon />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>Password and sessions</ItemTitle>
                <ItemDescription>Change your password or sign out other devices.</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button asChild variant="outline" size="sm">
                  <Link href="/account">Open account</Link>
                </Button>
              </ItemActions>
            </Item>
            {user.emailIsPlaceholder ? (
              <Item role="listitem" variant="outline" size="sm">
                <ItemContent>
                  <ItemTitle>No email on your account</ItemTitle>
                  <ItemDescription>Optional. Add one later if your workspace turns on email notifications.</ItemDescription>
                </ItemContent>
              </Item>
            ) : null}
          </ItemGroup>
        </SectionCard>
      </div>
    </>
  );
}

export default function WorkspaceHome(props: PageProps<"/w/[workspace]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Home params={props.params} />
    </Suspense>
  );
}
