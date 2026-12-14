import { KeyRoundIcon, LaptopIcon, MailCheckIcon, MonitorSmartphoneIcon, ShieldCheckIcon, Trash2Icon, UserRoundIcon } from "lucide-react";
import { DeleteAccountForm } from "@/components/settings/governance-forms";
import { TwoFactorPanel } from "@/components/auth/two-factor-forms";
import { VerifyEmail } from "@/components/channels/channel-forms";
import { emailStatus } from "@/server/channels/service";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { PasswordForm, ProfileForm } from "@/components/account/account-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { getAuth } from "@/server/auth";
import { revokeOtherSessionsAction } from "@/server/auth/actions";
import { getSession, requireUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Account" };

function deviceLabel(ua: string | null | undefined): string {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

async function Account() {
  const user = await requireUser("/account");
  const [current, sessions, emailState] = await Promise.all([getSession(), getAuth().api.listSessions({ headers: await headers() }), emailStatus(user.id)]);
  const others = sessions.filter((s) => s.token !== current?.session.token);

  return (
    <>
      <PageHeader title="Account" description={`Signed in as @${user.username}. Your username can't be changed.`} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <SectionCard title="Profile" icon={UserRoundIcon}>
          <ProfileForm name={user.name} email={user.emailIsPlaceholder ? "" : user.email} />
        </SectionCard>
        <SectionCard title="Password" icon={KeyRoundIcon}>
          <PasswordForm />
        </SectionCard>
      <SectionCard title="Two-factor sign-in" icon={ShieldCheckIcon} description="A code from an authenticator app on top of your password.">
        <TwoFactorPanel enabled={Boolean((user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled)} />
      </SectionCard>
      <SectionCard title="Delete account" icon={Trash2Icon}>
        <DeleteAccountForm />
      </SectionCard>
        <SectionCard className="lg:col-span-2" title="Email verification" icon={MailCheckIcon} description="A verified email gets notifications you route to email and lets you reset your own password.">
          <VerifyEmail {...emailState} />
        </SectionCard>
        <SectionCard
          className="lg:col-span-2"
          title="Signed-in devices"
          icon={MonitorSmartphoneIcon}
          description="Sessions last 30 days. Sign out any device you don't recognise."
          action={
            others.length ? (
              <form action={revokeOtherSessionsAction}>
                <Button type="submit" variant="outline" size="sm">
                  Sign out other devices
                </Button>
              </form>
            ) : null
          }
        >
          <ItemGroup className="gap-2">
            {sessions.map((s) => (
              <Item key={s.id} role="listitem" variant="outline" size="sm">
                <ItemMedia variant="icon">
                  <LaptopIcon />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>{deviceLabel(s.userAgent)}</ItemTitle>
                  <ItemDescription>
                    Signed in {new Date(s.createdAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>{s.token === current?.session.token ? <Badge variant="success">This device</Badge> : null}</ItemActions>
              </Item>
            ))}
          </ItemGroup>
        </SectionCard>
      </div>
    </>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Account />
    </Suspense>
  );
}
