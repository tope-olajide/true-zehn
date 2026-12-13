"use client";

import { CheckIcon, CopyIcon, DownloadIcon, KeyRoundIcon, RssIcon, UploadIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { createTokenAction, importFeedAction, importFileAction, revokeTokenAction, type ImportState } from "@/server/library/capture-actions";

function useDone(state: ImportState, refresh = true) {
  const router = useRouter();
  const last = useRef<ImportState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok && state.message) toast.success(state.message);
    else if (state.error) toast.error(state.error);
    if (state.ok && refresh) router.refresh();
  }, [state, router, refresh]);
}

/**
 * The bookmarklet. React refuses javascript: URLs in href, so the link is set on the element
 * directly; it only opens TrueZehn's own /save page in a small window.
 */
export function Bookmarklet({ origin }: { origin: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const code = `javascript:(()=>{const e=encodeURIComponent;window.open('${origin}/save?url='+e(location.href)+'&title='+e(document.title)+'&text='+e(String(getSelection()||'').slice(0,2000)),'truezehn','width=680,height=820')})()`;
  useEffect(() => {
    ref.current?.setAttribute("href", code);
  }, [code]);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <a ref={ref} onClick={(e) => e.preventDefault()} draggable className="inline-flex cursor-grab items-center gap-2 rounded-md border bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
        Save to TrueZehn
      </a>
      <span className="text-xs text-muted-foreground">Drag this button to your bookmarks bar. Click it on any page to save it.</span>
    </div>
  );
}

export function TokenCreator({ slug }: { slug: string }) {
  const [state, action] = useActionState<ImportState, FormData>(createTokenAction, {});
  const [copied, setCopied] = useState(false);
  useDone(state);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <WorkspaceField slug={slug} />
        <div className="min-w-48 flex-1">
          <TextField name="name" label="Token name" placeholder="Firefox on my laptop" maxLength={40} error={state.fieldErrors?.name} />
        </div>
        <PendingButton size="sm">
          <KeyRoundIcon data-icon="inline-start" />
          Create capture token
        </PendingButton>
      </form>
      {state.token ? (
        <div className="flex flex-col gap-1 rounded-md border border-attention/50 bg-attention/10 p-3">
          <p className="text-sm font-medium">Copy this token now. It won&apos;t be shown again.</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded bg-muted px-2 py-1 font-mono text-xs" aria-label="New capture token">
              {state.token}
            </code>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(state.token!);
                setCopied(true);
              }}
            >
              {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">It can only save to your own Library, works for a year, and can be revoked below.</p>
        </div>
      ) : null}
    </div>
  );
}

export function RevokeToken({ slug, id, name }: { slug: string; id: string; name: string }) {
  // Toast from the action: the row (and this component) disappears as soon as the list refreshes.
  const [, action] = useActionState<ImportState, FormData>(async (p, fd) => {
    const r = await revokeTokenAction(p, fd);
    if (r.ok) toast.success(r.message ?? "Token revoked");
    else if (r.error) toast.error(r.error);
    return r;
  }, {});
  return (
    <form action={action} onSubmit={(e) => !confirm(`Revoke “${name}”? Anything using it stops working.`) && e.preventDefault()}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="tokenId" value={id} />
      <PendingButton size="sm" variant="ghost" className="text-destructive">
        Revoke<span className="sr-only"> {name}</span>
      </PendingButton>
    </form>
  );
}

export function ImportFile({ slug }: { slug: string }) {
  const [state, action] = useActionState<ImportState, FormData>(importFileAction, {});
  useDone(state);
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-3">
        <WorkspaceField slug={slug} />
        <FormError error={state.error} />
        <Field data-invalid={state.fieldErrors?.file ? true : undefined}>
          <FieldLabel htmlFor="import-file">File (up to 2 MB)</FieldLabel>
          <input id="import-file" name="file" type="file" accept=".html,.htm,.csv,.opml,.xml,text/html,text/csv" className="text-sm file:mr-3 file:rounded-md file:border file:bg-transparent file:px-3 file:py-1.5" />
          <FieldDescription>Browser bookmarks (.html export), a CSV from Pocket, Instapaper, Raindrop or a spreadsheet with a URL column, or an OPML feed list.</FieldDescription>
          {state.fieldErrors?.file ? <FieldError>{state.fieldErrors.file}</FieldError> : null}
        </Field>
        <PendingButton size="sm" variant="outline" className="self-start" pendingLabel="Importing…">
          <UploadIcon data-icon="inline-start" />
          Import
        </PendingButton>
      </form>
      {state.ok && state.message && !state.feeds ? (
        <p className="text-sm" role="status">
          {state.message}
        </p>
      ) : null}
      {state.feeds?.length ? (
        <ul className="flex flex-col divide-y rounded-md border" aria-label="Feeds from your OPML file">
          {state.feeds.map((f) => (
            <li key={f.url} className="flex flex-wrap items-center gap-2 p-2 text-sm">
              <span className="min-w-48 flex-1">
                {f.title}
                <span className="block truncate text-xs text-muted-foreground">{f.url}</span>
              </span>
              <FeedButton slug={slug} url={f.url} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function FeedButton({ slug, url }: { slug: string; url: string }) {
  const [state, action] = useActionState<ImportState, FormData>(importFeedAction, {});
  useDone(state);
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="feedUrl" value={url} />
      <PendingButton size="sm" variant="outline" pendingLabel="Importing…" disabled={state.ok}>
        {state.ok ? "Imported" : state.fieldErrors?.feedUrl ? "Try again" : "Import latest"}
      </PendingButton>
      {state.fieldErrors?.feedUrl ? <p className="text-xs text-destructive">{state.fieldErrors.feedUrl}</p> : null}
    </form>
  );
}

export function ImportFeed({ slug }: { slug: string }) {
  const [state, action] = useActionState<ImportState, FormData>(importFeedAction, {});
  useDone(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-2">
      <WorkspaceField slug={slug} />
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-60 flex-1">
          <TextField name="feedUrl" label="RSS or Atom feed URL" inputMode="url" placeholder="https://example.com/feed.xml" defaultValue={state.values?.feedUrl} error={state.fieldErrors?.feedUrl} />
        </div>
        <PendingButton size="sm" variant="outline" pendingLabel="Fetching…">
          <RssIcon data-icon="inline-start" />
          Import latest
        </PendingButton>
      </div>
      {state.ok && state.message ? (
        <p className="text-sm" role="status">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function ExtensionDownload() {
  return (
    <Button asChild size="sm" variant="outline">
      <a href="/truezehn-extension.zip" download>
        <DownloadIcon data-icon="inline-start" />
        Download the extension (.zip)
      </a>
    </Button>
  );
}
