import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";
import { requireWorkspace } from "@/server/workspaces/context";

async function Shell({ params, children }: { params: LayoutProps<"/w/[workspace]">["params"]; children: React.ReactNode }) {
  const { workspace } = await params;
  const ctx = await requireWorkspace(workspace);
  return (
    <AppShell user={ctx.shellUser} workspace={ctx.shellWorkspace} workspaces={ctx.shellWorkspaces}>
      {children}
    </AppShell>
  );
}

export default function WorkspaceLayout({ params, children }: LayoutProps<"/w/[workspace]">) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <Shell params={params}>{children}</Shell>
    </Suspense>
  );
}
