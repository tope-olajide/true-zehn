"use client";

import { ExternalLinkIcon, GitPullRequestIcon, Trash2Icon } from "lucide-react";
import { useActionState, useState } from "react";
import { PendingButton } from "@/components/shared/form-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { manifestFormAction, removeAppAction } from "@/server/github/actions";
import type { ActionResult } from "@/server/errors";

/** Builds and submits the manifest form to github.com (GitHub requires a top-level POST). */
function CreateAppButton() {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      onClick={async () => {
        setBusy(true);
        const { action, manifest } = await manifestFormAction();
        const form = document.createElement("form");
        form.method = "post";
        form.action = action;
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = "manifest";
        input.value = manifest;
        form.appendChild(input);
        document.body.appendChild(form);
        form.submit();
      }}
      disabled={busy}
    >
      {busy ? <Spinner data-icon="inline-start" /> : <GitPullRequestIcon data-icon="inline-start" />}
      Create the GitHub App
    </Button>
  );
}

export function GithubAdminPanel({ app }: { app: { name: string; slug: string; htmlUrl: string; createdAt: string } | null }) {
  const [, remove] = useActionState<ActionResult>(removeAppAction, {});
  if (!app) {
    return (
      <div className="flex flex-col gap-4">
        <p className="flex items-center gap-2 text-sm">
          GitHub App: <Badge variant="muted">Not configured</Badge>
        </p>
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
          <li>Click <strong className="text-foreground">Create the GitHub App</strong>. GitHub opens with the app already filled in: read-only access to pull requests, issues, contents and metadata, with webhooks pointed at this site.</li>
          <li>Pick the account that should own the app (yours or an organisation), then click <strong className="text-foreground">Create GitHub App</strong> on GitHub.</li>
          <li>GitHub sends you back here. The app&apos;s private key and webhook secret are stored encrypted; nobody can read them in the app.</li>
          <li>Then a workspace admin opens <strong className="text-foreground">Integrations</strong> in their workspace and connects the repositories they want.</li>
        </ol>
        <p className="text-xs text-muted-foreground">Create the app from the site address people will use (production), because GitHub sends webhooks to the address it was created from.</p>
        <CreateAppButton />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        GitHub App: <Badge variant="success">Configured</Badge> <strong>{app.name}</strong>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <a href={app.htmlUrl} target="_blank" rel="noreferrer noopener">
            Open on GitHub
            <ExternalLinkIcon data-icon="inline-end" />
          </a>
        </Button>
        <form action={remove} onSubmit={(e) => !confirm("Remove the GitHub App from TrueZehn? Workspaces stop syncing until it's set up again. Imported activity stays.") && e.preventDefault()}>
          <PendingButton variant="ghost" size="sm" className="text-destructive">
            <Trash2Icon data-icon="inline-start" />
            Remove from TrueZehn
          </PendingButton>
        </form>
      </div>
      <p className="text-xs text-muted-foreground">Removing it here doesn&apos;t delete the app on GitHub. Delete it there too if you no longer need it.</p>
    </div>
  );
}
