import { SearchXIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

/** In-workspace 404: missing pages, hidden private teams, and people who aren't here look the same. */
export default function InWorkspaceNotFound() {
  return (
    <EmptyState
      icon={SearchXIcon}
      title="Page not found"
      description="It doesn't exist, or you don't have access to it."
      action={
        <Button asChild variant="outline">
          <Link href="/app">Go to your workspaces</Link>
        </Button>
      }
    />
  );
}
