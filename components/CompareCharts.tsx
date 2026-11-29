import type { ChannelRow } from "@/lib/campaigns";
import { bottleneck, conversions } from "@/lib/diagnose";
import { inr, pct } from "@/lib/format";

// Cost per person by channel: one series, sorted, with the rule thresholds drawn as reference lines.
export function CostBars({ rows, scaleBelow, stopAbove }: { rows: ChannelRow[]; scaleBelow: number; stopAbove: number }) {
  const data = rows.filter((r) => r.cost_per_attendee != null).sort((a, b) => a.cost_per_attendee! - b.cost_per_attendee!);
  if (!data.length) return <p className="text-sm text-ink-3">No attendees yet, so there is no cost per person to compare.</p>;
  const max = Math.max(...data.map((r) => r.cost_per_attendee!), stopAbove) * 1.08;
  const at = (v: number) => `${(v / max) * 100}%`;
  return (
    <figure className="max-w-3xl">
      <div className="relative">
        <div className="pointer-events-none absolute inset-y-0 left-[9.5rem] right-14 sm:left-44">
          {[{ v: scaleBelow, l: `Scale below ${inr(scaleBelow)}`, c: "border-call-scale" }, { v: stopAbove, l: `Stop above ${inr(stopAbove)}`, c: "border-call-stop" }].map((t) => (
            <div key={t.v} className={`absolute inset-y-0 border-l border-dashed ${t.c}`} style={{ left: at(t.v) }}>
              <span className="absolute -top-5 -translate-x-1/2 whitespace-nowrap text-[11px] text-ink-3">{t.l}</span>
            </div>
          ))}
        </div>
        <ul className="space-y-2.5 pt-6">
          {data.map((r) => (
            <li key={r.campaign_id} className="grid grid-cols-[9rem_1fr_3.5rem] items-center gap-2 sm:grid-cols-[10.5rem_1fr_3.5rem]">
              <span className="truncate text-sm text-ink-2">{r.campaign_name}</span>
              <span className="h-2 w-full"><span className="block h-full rounded-r-[4px] bg-ink-2" style={{ width: at(r.cost_per_attendee!) }} /></span>
              <span className="num text-right text-sm text-ink">{inr(r.cost_per_attendee)}</span>
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="mt-3 text-xs text-ink-3">Spend ÷ attendees credited to that channel. Walk-ins are not credited to any channel.</figcaption>
    </figure>
  );
}

// Side-by-side drop-off: each channel's conversion at each people step; the weakest step per channel is marked.
export function DropOffGrid({ rows, eventHeld }: { rows: ChannelRow[]; eventHeld: boolean }) {
  const steps = conversions(rows[0], eventHeld);
  // Sequential single-hue wash: darker = more people moved on.
  const wash = (v: number | null) => (v == null ? "transparent" : `color-mix(in oklab, var(--color-accent) ${Math.round(Math.max(0, Math.min(1, (v - 0.4) / 0.6)) * 28)}%, var(--color-surface))`);
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[560px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-ink-3">
            <th scope="col" className="py-2.5 pr-4 text-left font-normal">Channel</th>
            {steps.map((s) => <th key={s.step} scope="col" className="px-2 py-2.5 text-right font-normal">{s.from} → {s.to}</th>)}
            <th scope="col" className="py-2.5 pl-4 text-left font-normal">Weakest step</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const conv = conversions(r, eventHeld);
            const weak = bottleneck(r, eventHeld);
            return (
              <tr key={r.campaign_id} className="border-b border-line-2">
                <td className="py-2.5 pr-4 text-ink-2">{r.campaign_name}</td>
                {conv.map((c) => (
                  <td key={c.step} className="px-1 py-1">
                    <span className={`num block rounded-sm px-2 py-1.5 text-right ${weak?.step === c.step ? "font-semibold text-call-stop" : "text-ink"}`}
                      style={{ background: wash(c.rate) }}>
                      {pct(c.rate)}
                    </span>
                  </td>
                ))}
                <td className="py-2.5 pl-4 text-ink-2">{weak ? `${weak.from} → ${weak.to}` : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-ink-3">
        Known person → Registered compares registrations credited to the channel with people it first identified, so it can pass 100% when people first seen elsewhere registered through it.
      </p>
    </div>
  );
}
