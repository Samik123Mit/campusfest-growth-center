"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ChannelRow } from "@/lib/campaigns";
import { inr, int, pct } from "@/lib/format";
import { Call } from "./Call";

type Key = "campaign_name" | "owner_name" | "spend" | "registrations" | "confirmed" | "attended" | "show_up" | "cost_per_attendee" | "call";
const COLS: { key: Key; label: string; num?: boolean; fmt?: (r: ChannelRow) => string }[] = [
  { key: "campaign_name", label: "Channel" },
  { key: "owner_name", label: "Owner" },
  { key: "spend", label: "Spent", num: true, fmt: (r) => inr(r.spend) },
  { key: "registrations", label: "Registered", num: true, fmt: (r) => int(r.registrations) },
  { key: "confirmed", label: "Confirmed", num: true, fmt: (r) => int(r.confirmed) },
  { key: "attended", label: "Came", num: true, fmt: (r) => int(r.attended) },
  { key: "show_up", label: "Show-up", num: true, fmt: (r) => pct(r.show_up) },
  { key: "cost_per_attendee", label: "Cost per person", num: true, fmt: (r) => inr(r.cost_per_attendee) },
  { key: "call", label: "Our call" },
];
const CALL_ORDER = { "Scale up": 0, Keep: 1, Change: 2, Stop: 3, "No data": 4 };

export function CampaignTable({ rows, qs }: { rows: ChannelRow[]; qs: string }) {
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "cost_per_attendee", dir: 1 });
  const sorted = useMemo(() => {
    const v = (r: ChannelRow) => (sort.key === "call" ? CALL_ORDER[r.verdict.call] : r[sort.key]);
    return [...rows].sort((a, b) => {
      const x = v(a), y = v(b);
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [rows, sort]);

  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[860px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line">
            {COLS.map((c) => {
              const active = sort.key === c.key;
              return (
                <th key={c.key} scope="col" aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                  className={`py-2.5 pr-4 font-normal text-ink-3 last:pr-0 ${c.num ? "text-right" : "text-left"}`}>
                  <button onClick={() => setSort({ key: c.key, dir: active ? (-sort.dir as 1 | -1) : c.num ? -1 : 1 })}
                    className={`inline-flex items-center gap-1 hover:text-ink ${active ? "text-ink" : ""}`}>
                    {c.label}
                    <span aria-hidden className="w-2 text-[10px]">{active ? (sort.dir === 1 ? "↑" : "↓") : ""}</span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.campaign_id} className="group border-b border-line-2 transition-colors hover:bg-surface">
              <td className="py-3 pr-4">
                <Link href={`/campaigns/${r.campaign_id}${qs}`} className="font-medium text-ink underline-offset-4 group-hover:underline">
                  {r.campaign_name}
                </Link>
              </td>
              <td className="py-3 pr-4 text-ink-2">{r.owner_name}</td>
              {COLS.slice(2, 8).map((c) => (
                <td key={c.key} className="num py-3 pr-4 text-right text-ink">{c.fmt!(r)}</td>
              ))}
              <td className="py-3"><Call call={r.verdict.call} title={r.verdict.reason} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
