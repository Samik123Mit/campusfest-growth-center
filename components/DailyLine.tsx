import type { TrendPoint } from "@/lib/metrics";
import { day } from "@/lib/format";

// One small daily series. Labels are HTML (outside the SVG) so they never stretch.
// shortcut: no hover crosshair here (values are in the table view below); add one if reviewers ask.
export function DailyLine({ title, points, fmt, tone = "ink" }: {
  title: string; points: TrendPoint[]; fmt: (v: number) => string; tone?: "ink" | "accent";
}) {
  const vals = points.map((p) => p.value);
  const max = Math.max(...vals, 1);
  const total = vals.reduce((s, v) => s + v, 0);
  const n = Math.max(points.length - 1, 1);
  const d = points.map((p, i) => `${i ? "L" : "M"}${((i / n) * 100).toFixed(2)},${(40 - (Math.max(p.value, 0) / max) * 38).toFixed(2)}`).join("");
  const peak = points[vals.indexOf(max)];
  return (
    <figure>
      <figcaption className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-ink-2">{title}</span>
        <span className="text-xs text-ink-3">Total <span className="num text-ink">{fmt(total)}</span> · peak <span className="num text-ink">{fmt(max)}</span>{peak ? ` on ${day(peak.period_start, false)}` : ""}</span>
      </figcaption>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-2 h-24 w-full overflow-visible" role="img"
        aria-label={`${title}, daily. Total ${fmt(total)}, peak ${fmt(max)}.`}>
        <line x1="0" x2="100" y1="40" y2="40" stroke="var(--color-line)" vectorEffect="non-scaling-stroke" />
        <path d={d} fill="none" stroke={tone === "accent" ? "var(--color-accent)" : "var(--color-ink)"} strokeWidth={1.5}
          strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {points.length > 0 && (
        <div className="mt-1 flex justify-between text-[11px] text-ink-3">
          <span>{day(points[0].period_start, false)}</span><span>{day(points.at(-1)!.period_start, false)}</span>
        </div>
      )}
    </figure>
  );
}
