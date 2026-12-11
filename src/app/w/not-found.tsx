import { SearchXIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

export default function WorkspaceNotFound() {
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <EmptyState
        icon={SearchXIcon}
        title="Workspace not found"
        description="It doesn't exist, or you're not a member. Ask its owner for an invite link."
        action={
          <Button asChild>
            <Link href="/app">Go to your workspaces</Link>
          </Button>
        }
      />
    </main>
  );
}
