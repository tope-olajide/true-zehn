import { BookmarkIcon, KeyRoundIcon, PuzzleIcon, RssIcon, Share2Icon, UploadIcon } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Bookmarklet, ExtensionDownload, ImportFeed, ImportFile, RevokeToken, TokenCreator } from "@/components/library/capture-tools";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { formatDate } from "@/lib/time";
import { can } from "@/server/authz/policy";
import { listCaptureTokens } from "@/server/library/capture-service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Capture and import" };

async function Capture({ params }: { params: PageProps<"/w/[workspace]/library/capture">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  if (!can(actor.role, "content.write")) notFound();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  const tokens = await listCaptureTokens(actor);
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone);
  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={`/w/${slug}/library`}>Library</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Capture and import</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <PageHeader title="Capture and import" description={`Save from anywhere to your Library in ${workspace.name}. Everything arrives private, in your Inbox.`} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <SectionCard title="Bookmarklet" icon={BookmarkIcon} description="Works in every desktop browser, nothing to install.">
          <Bookmarklet origin={origin} />
          <p className="mt-3 text-xs text-muted-foreground">It opens a small TrueZehn window with the page and any selected text filled in. You&apos;re asked to sign in if you aren&apos;t.</p>
        </SectionCard>

        <SectionCard title="Share from your phone" icon={Share2Icon} description="Android, through the system share sheet.">
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
            <li>Open TrueZehn in Chrome or Edge on Android and choose <strong>Install app</strong> (or Add to Home screen).</li>
            <li>In any app, tap <strong>Share</strong> and pick <strong>TrueZehn</strong>. The link and text arrive in the save window.</li>
          </ol>
          <p className="mt-2 text-xs text-muted-foreground">On iPhone, use the bookmarklet in Safari, or copy the link into Save to library.</p>
        </SectionCard>

        <SectionCard className="lg:col-span-2" title="Browser extension" icon={PuzzleIcon} description="Save the page you're on in one click, with your selection as a note. Chrome, Edge and Firefox.">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-3 text-sm">
              <ExtensionDownload />
              <ol className="flex list-decimal flex-col gap-1.5 pl-5">
                <li>
                  <strong>Chrome or Edge:</strong> unzip it, open <code>chrome://extensions</code> (or <code>edge://extensions</code>), turn on Developer mode, click <strong>Load unpacked</strong>, and pick the folder.
                </li>
                <li>
                  <strong>Firefox:</strong> open <code>about:debugging#/runtime/this-firefox</code>, click <strong>Load Temporary Add-on</strong>, and pick <code>manifest.json</code> from the unzipped folder.
                </li>
                <li>Click the TrueZehn icon, enter <code>{origin}</code> and a capture token from the right, then Connect.</li>
              </ol>
              <p className="text-xs text-muted-foreground">The extension asks for permission to reach this one site only, and reads a page only when you click its button.</p>
            </div>
            <div className="flex flex-col gap-4">
              <TokenCreator slug={slug} />
              {tokens.length ? (
                <ul className="flex flex-col divide-y text-sm" aria-label="Your capture tokens">
                  {tokens.map((t) => (
                    <li key={t.id} className="flex items-center gap-2 py-2">
                      <KeyRoundIcon className="size-4 text-muted-foreground" aria-hidden />
                      <span className="flex-1">
                        {t.name} <code className="text-xs text-muted-foreground">{t.prefix}…</code>
                        <span className="block text-xs text-muted-foreground">
                          {t.lastUsedAt ? `last used ${fmt(t.lastUsedAt)}` : "never used"} · expires {fmt(t.expiresAt)}
                        </span>
                      </span>
                      <RevokeToken slug={slug} id={t.id} name={t.name} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">No capture tokens yet.</p>
              )}
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Import a file" icon={UploadIcon} description="Bookmarks, read-later exports, or a feed list.">
          <ImportFile slug={slug} />
          <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-xs text-muted-foreground">
            <li>Bookmarks: in your browser&apos;s bookmark manager choose Export bookmarks (an .html file). Folders become topics.</li>
            <li>Pocket: export as CSV. Instapaper: Settings → Export CSV. Archived items arrive as Completed.</li>
            <li>Up to 500 links per file; links you already saved are skipped.</li>
          </ul>
        </SectionCard>

        <SectionCard title="RSS and Atom" icon={RssIcon} description="Bring in a feed's newest 20 posts now. TrueZehn doesn't poll feeds in the background.">
          <ImportFeed slug={slug} />
        </SectionCard>
      </div>
    </>
  );
}

export default function CapturePage(props: PageProps<"/w/[workspace]/library/capture">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Capture params={props.params} />
    </Suspense>
  );
}
