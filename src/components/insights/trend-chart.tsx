import type { Bucket } from "@/server/insights/rules";

type Marker = { id: string; title: string; onDate: string };

/**
 * Small bar chart in plain SVG (no chart library on the bundle). Experiment markers are dashed
 * lines at the bucket they fall in. The same numbers are available as a table for screen readers
 * and for anyone who wants exact values.
 */
export function TrendChart({ title, series, buckets, markers }: { title: string; series: number[]; buckets: Bucket[]; markers: Marker[] }) {
  const max = Math.max(1, ...series);
  const w = 280;
  const h = 64;
  const gap = 2;
  const bw = Math.max(2, (w - gap * (series.length - 1)) / Math.max(1, series.length));
  const at = (i: number) => i * (bw + gap);
  const placed = markers.map((m) => ({ ...m, i: buckets.findIndex((b) => m.onDate >= b.from && m.onDate <= b.to) })).filter((m) => m.i >= 0);
  return (
    <figure className="flex flex-col gap-1">
      <svg viewBox={`0 0 ${w} ${h + 2}`} className="h-16 w-full" role="img" aria-label={`${title}: ${series.reduce((a, b) => a + b, 0)} in total across ${buckets.length} ${buckets.length === 1 ? "bucket" : "buckets"}`} preserveAspectRatio="none">
        {series.map((v, i) => {
          const bh = v ? Math.max(2, (v / max) * h) : 0;
          return (
            <rect key={i} x={at(i)} y={h - bh} width={bw} height={bh} rx={1} className="fill-primary/70">
              <title>{`${buckets[i]?.label ?? ""}: ${v}`}</title>
            </rect>
          );
        })}
        <line x1={0} x2={w} y1={h + 1} y2={h + 1} className="stroke-border" strokeWidth={1} />
        {placed.map((m) => (
          <line key={m.id} x1={at(m.i) + bw / 2} x2={at(m.i) + bw / 2} y1={0} y2={h} className="stroke-foreground/60" strokeWidth={1} strokeDasharray="3 2">
            <title>{`${m.title} (${m.onDate})`}</title>
          </line>
        ))}
      </svg>
      <figcaption className="flex justify-between text-[0.65rem] text-muted-foreground">
        <span>{buckets[0]?.label}</span>
        {placed.length ? <span>┆ {placed.map((m) => m.title).join(", ")}</span> : null}
        <span>{buckets.at(-1)?.label}</span>
      </figcaption>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground underline-offset-4 hover:underline">Show the numbers</summary>
        <table className="mt-1 w-full text-left">
          <caption className="sr-only">{title} by period</caption>
          <thead>
            <tr>
              <th scope="col" className="font-medium">
                From
              </th>
              <th scope="col" className="text-right font-medium">
                Count
              </th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((b, i) => (
              <tr key={b.from}>
                <th scope="row" className="font-normal">
                  {b.label}
                </th>
                <td className="text-right tabular-nums">{series[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
