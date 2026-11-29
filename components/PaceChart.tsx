"use client";

import { useEffect, useRef, useState } from "react";
import type { PacePoint } from "@/lib/pace";
import { day, int, pct } from "@/lib/format";

const H = 260, L = 52, R = 64, T = 16, B = 32;

function niceMax(v: number) {
  const step = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / step) * step;
}

export function PaceChart({ series, asOf, alarmRatio }: { series: PacePoint[]; asOf: string; alarmRatio: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(760);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  if (!series.length) return null;
  const max = niceMax(Math.max(...series.map((s) => Math.max(s.expected, s.actual ?? 0))) * 1.05);
  const x = (i: number) => L + (i / (series.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const path = (pts: [number, number][]) => pts.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join("");

  const expected = series.map((s, i) => [x(i), y(s.expected)] as [number, number]);
  const alarm = series.map((s, i) => [x(i), y(s.expected * alarmRatio)] as [number, number]);
  const actualPts = series.flatMap((s, i) => (s.actual == null ? [] : [[x(i), y(s.actual)] as [number, number]]));
  const lastActual = series.filter((s) => s.actual != null).at(-1);
  const switchIdx = series.findIndex((s, i) => i > 0 && s.goal !== series[i - 1].goal);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => Math.round(max * k));
  const h = hover != null ? series[hover] : null;

  return (
    <figure className="relative">
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
        <span className="flex items-center gap-2"><span className="h-0.5 w-4 rounded bg-ink" />Registrations so far</span>
        <span className="flex items-center gap-2"><span className="h-0.5 w-4 rounded bg-accent" />Where the goal says we should be</span>
        <span className="flex items-center gap-2"><span className="w-4 border-t border-dashed border-call-stop" />Alarm line ({pct(alarmRatio)} of pace)</span>
      </div>
      <div ref={box} className="w-full">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block" role="img"
        aria-label={`Cumulative registrations against the pace line, weekly. ${lastActual ? `Latest: ${int(lastActual.actual)} against ${int(lastActual.expected)} expected.` : ""}`}
        onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--color-line-2)" />
            <text x={L - 10} y={y(t)} dy="0.32em" textAnchor="end" className="num fill-ink-3 text-[11px]">{int(t)}</text>
          </g>
        ))}
        {series.map((s, i) => (i % (W < 560 ? 3 : 2) === 0 || i === series.length - 1) && (
          <text key={s.week} x={x(i)} y={H - 10} textAnchor="middle" className="fill-ink-3 text-[11px]">{day(s.week_end, false)}</text>
        ))}
        {switchIdx > 0 && (
          <g>
            <line x1={x(switchIdx - 0.5)} x2={x(switchIdx - 0.5)} y1={T} y2={H - B} stroke="var(--color-line)" strokeDasharray="2 3" />
            <text x={x(switchIdx - 0.5) + 6} y={T + 10} className="fill-ink-3 text-[11px]">Revised plan: goal {int(series[switchIdx].goal)}</text>
          </g>
        )}
        <path d={path(alarm)} fill="none" stroke="var(--color-call-stop)" strokeWidth={1} strokeDasharray="4 4" opacity={0.7} />
        <path d={path(expected)} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" />
        {actualPts.length > 0 && <path d={path(actualPts)} fill="none" stroke="var(--color-ink)" strokeWidth={2} strokeLinejoin="round" />}
        {lastActual && (
          <g>
            <circle cx={actualPts.at(-1)![0]} cy={actualPts.at(-1)![1]} r={4} fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth={2} />
            <text x={actualPts.at(-1)![0] + 8} y={actualPts.at(-1)![1]} dy="0.32em" className="num fill-ink text-[12px] font-medium">{int(lastActual.actual)}</text>
          </g>
        )}
        <text x={expected.at(-1)![0] + 8} y={expected.at(-1)![1]} dy="0.32em" className="num fill-accent text-[12px] font-medium">{int(series.at(-1)!.expected)}</text>

        {h && hover != null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--color-ink-4)" />}
        {series.map((s, i) => (
          <rect key={s.week} x={x(i) - (W - L - R) / (series.length - 1) / 2} y={T} width={(W - L - R) / (series.length - 1)} height={H - T - B}
            fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      </div>
      {h && hover != null && (
        <div className="pointer-events-none absolute top-8 z-10 w-52 rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-float"
          style={{ left: `clamp(0px, calc(${(x(hover) / W) * 100}% + 12px), calc(100% - 13rem))` }}>
          <p className="font-medium text-ink">Week ending {day(h.week_end)}</p>
          <dl className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-ink-2">
            <dt>Registered</dt><dd className="num text-right text-ink">{h.actual == null ? "after " + day(asOf, false) : int(h.actual)}</dd>
            <dt>Expected</dt><dd className="num text-right">{int(h.expected)}</dd>
            {h.actual != null && h.expected > 0 && <><dt>Of pace</dt><dd className="num text-right">{pct(h.actual / h.expected)}</dd></>}
            <dt>Goal</dt><dd className="num text-right">{int(h.goal)}</dd>
          </dl>
        </div>
      )}
      <figcaption className="sr-only">
        Weekly table: {series.map((s) => `${day(s.week_end)}: ${s.actual == null ? "no data yet" : int(s.actual)} registered, ${int(s.expected)} expected`).join("; ")}.
      </figcaption>
    </figure>
  );
}
