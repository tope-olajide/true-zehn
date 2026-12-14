import { ColumnsIcon, InfoIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { compareMetrics, periodLabel } from "@/server/recaps/rules";
import { getRecap, listRecaps } from "@/server/recaps/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Compare recaps" };

const audienceText = (a: string) => (a === "private" ? "only the creator" : a === "team" ? "a team" : "the workspace");

async function Compare({ params, searchParams }: { params: PageProps<"/w/[workspace]/recaps/compare">["params"]; searchParams: PageProps<"/w/[workspace]/recaps/compare">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor } = await requireWorkspace(slug);
  const rows = await listRecaps(actor);
  const pick = (v: unknown) => (typeof v === "string" && rows.some((r) => r.id === v) ? v : null);
  const aId = pick(sp.a) ?? rows[1]?.id ?? null;
  const bId = pick(sp.b) ?? rows.find((r) => r.id !== aId)?.id ?? null;
  const [a, b] = await Promise.all([aId ? getRecap(actor, aId).catch(() => null) : null, bId ? getRecap(actor, bId).catch(() => null) : null]);
  const table = a && b ? compareMetrics(a.r.metrics, b.r.metrics) : [];
  const label = (r: (typeof rows)[number]) => `${r.title} (${periodLabel(r.period)})`;
  return (
    <>
      <PageHeader title="Compare recaps" description="Two recaps side by side. Every number is the one each recap counted when it was generated." />
      <SectionCard title="Choose two recaps" icon={ColumnsIcon}>
        {rows.length < 2 ? (
          <p className="text-sm text-muted-foreground">
            You need at least two recaps to compare. <Link href={`/w/${slug}/recaps/new`} className="underline underline-offset-4">Make another recap</Link>.
          </p>
        ) : (
          <form method="get" className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field>
              <FieldLabel htmlFor="cmp-a">First</FieldLabel>
              <NativeSelect id="cmp-a" name="a" defaultValue={aId ?? ""}>
                {rows.map((r) => (
                  <NativeSelectOption key={r.id} value={r.id}>
                    {label(r)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="cmp-b">Second</FieldLabel>
              <NativeSelect id="cmp-b" name="b" defaultValue={bId ?? ""}>
                {rows.map((r) => (
                  <NativeSelectOption key={r.id} value={r.id}>
                    {label(r)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Button type="submit" size="sm">
              Compare
            </Button>
          </form>
        )}
      </SectionCard>

      {a && b ? (
        <div className="flex flex-col gap-3">
          {a.r.audience !== b.r.audience || a.r.subject.type !== b.r.subject.type ? (
            <Alert>
              <InfoIcon />
              <AlertDescription>
                These recaps count different things: the first is about {a.r.subject.name} for {audienceText(a.r.audience)}, the second about {b.r.subject.name} for {audienceText(b.r.audience)}. Compare with care.
              </AlertDescription>
            </Alert>
          ) : null}
          <Table>
            <TableCaption>Change is the second minus the first. A dash means that recap didn&apos;t count it (it was zero then).</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Measure</TableHead>
                <TableHead scope="col" className="text-right">
                  <Link href={`/w/${slug}/recaps/${a.r.id}`} className="underline-offset-4 hover:underline">
                    {periodLabel(a.r.period)}
                  </Link>
                </TableHead>
                <TableHead scope="col" className="text-right">
                  <Link href={`/w/${slug}/recaps/${b.r.id}`} className="underline-offset-4 hover:underline">
                    {periodLabel(b.r.period)}
                  </Link>
                </TableHead>
                <TableHead scope="col" className="text-right">
                  Change
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.length ? (
                table.map((row) => (
                  <TableRow key={row.key}>
                    <TableHead scope="row" className="font-normal">
                      {row.label}
                    </TableHead>
                    <TableCell className="text-right tabular-nums">{row.a ?? "–"}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.b ?? "–"}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.diff === null ? "–" : row.diff > 0 ? `+${row.diff}` : row.diff}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground">
                    Neither recap counted anything.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </>
  );
}

export default function ComparePage(props: PageProps<"/w/[workspace]/recaps/compare">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Compare params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
