"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api } from "@/lib/api";
import type { Plan } from "@/lib/campaigns";
import { inr } from "@/lib/format";

const STATUSES = ["planned", "active", "paused", "stopped", "done"];
const cell = "h-8 w-full rounded-sm border border-transparent bg-transparent px-1.5 text-sm text-ink transition-colors hover:border-line focus:border-accent focus:bg-surface focus:outline-none";

// Inline edit: each field saves on blur/change and shows its own error.
function Row({ p, onSaved }: { p: Plan; onSaved: () => void }) {
  const [err, setErr] = useState<string>();
  const [saved, setSaved] = useState(false);
  async function save(patch: Partial<Plan>) {
    const r = await api("PATCH", `/api/campaign-plans/${p.campaign_id}`, patch);
    setErr(r.error);
    if (!r.error) { setSaved(true); setTimeout(() => setSaved(false), 1200); onSaved(); }
  }
  const blur = (k: keyof Plan, v: string) => { if (v !== String(p[k] ?? "")) save({ [k]: v === "" ? null : v } as Partial<Plan>); };

  return (
    <>
      <tr className="border-b border-line-2 align-middle">
        <td className="py-1.5 pr-2">
          <input aria-label={`Name of ${p.campaign_id}`} defaultValue={p.name} className={`${cell} font-medium`} onBlur={(e) => blur("name", e.target.value)} />
          <span className="px-1.5 text-[11px] text-ink-3">{p.campaign_id} · {p.kind === "bet" ? "2026 bet" : "2025 channel"}</span>
        </td>
        <td className="py-1.5 pr-2"><input aria-label={`Owner of ${p.name}`} defaultValue={p.owner_name ?? ""} placeholder="Unassigned" className={cell} onBlur={(e) => blur("owner_name", e.target.value)} /></td>
        <td className="py-1.5 pr-2">
          <input aria-label={`2026 budget for ${p.name}`} type="number" min={0} step={1000} defaultValue={p.budget_2026_inr} className={`${cell} num text-right`}
            onBlur={(e) => blur("budget_2026_inr", e.target.value)} />
        </td>
        <td className="py-1.5 pr-2"><input aria-label={`Start of ${p.name}`} type="date" defaultValue={p.planned_start ?? ""} className={`${cell} num`} onBlur={(e) => blur("planned_start", e.target.value)} /></td>
        <td className="py-1.5 pr-2"><input aria-label={`End of ${p.name}`} type="date" defaultValue={p.planned_end ?? ""} className={`${cell} num`} onBlur={(e) => blur("planned_end", e.target.value)} /></td>
        <td className="py-1.5 pr-2">
          <select aria-label={`Status of ${p.name}`} defaultValue={p.status} className={cell} onChange={(e) => save({ status: e.target.value })}>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </td>
        <td className="py-1.5">
          {p.kind === "bet" ? (
            <input aria-label={`${p.metric_label ?? "Metric"} for ${p.name}`} title={p.metric_label ?? ""} type="number" step="any" defaultValue={p.metric_value ?? ""}
              placeholder="–" className={`${cell} num text-right`} onBlur={(e) => blur("metric_value", e.target.value)} />
          ) : <span className="px-1.5 text-xs text-ink-3">from data</span>}
        </td>
        <td className="w-12 py-1.5 text-right text-xs text-call-scale">{saved ? "Saved" : ""}</td>
      </tr>
      {err && <tr><td colSpan={8} role="alert" className="pb-2 text-xs text-call-stop">{p.name}: {err}</td></tr>}
    </>
  );
}

export function PlanTable({ plans, budget }: { plans: Plan[]; budget: number | null }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [name, setName] = useState("");
  const [err, setErr] = useState<string>();
  const refresh = () => start(() => router.refresh());
  const total = plans.reduce((s, p) => s + p.budget_2026_inr, 0);

  return (
    <div>
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="w-full min-w-[980px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-left text-ink-3">
              {["Campaign", "Owner", "2026 budget (₹)", "Start", "End", "Status", "Bet metric", ""].map((h) => (
                <th key={h} scope="col" className={`px-1.5 py-2.5 font-normal ${h.startsWith("2026") || h === "Bet metric" ? "text-right" : ""}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>{plans.map((p) => <Row key={p.campaign_id} p={p} onSaved={refresh} />)}</tbody>
          <tfoot>
            <tr className="text-sm">
              <td className="px-1.5 py-3 font-medium">Total</td><td />
              <td className={`num px-1.5 py-3 text-right font-semibold ${budget != null && total > budget ? "text-call-stop" : ""}`}>{inr(total)}</td>
              <td colSpan={5} className="px-1.5 py-3 text-xs text-ink-3">
                {budget != null && (total > budget ? `${inr(total - budget)} over the ${inr(budget)} budget` : `${inr(budget - total)} left of ${inr(budget)}`)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <form className="mt-4 flex flex-wrap items-center gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const r = await api("POST", "/api/campaign-plans", { name });
        setErr(r.error);
        if (!r.error) { setName(""); refresh(); }
      }}>
        <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="New campaign or bet name"
          className="h-9 w-72 max-w-full rounded-sm border border-line bg-surface px-2.5 text-sm focus:border-accent focus:outline-none" />
        <button className="h-9 rounded-sm border border-line bg-surface px-3.5 text-sm font-medium hover:border-ink-4">Add campaign</button>
        {err && <p role="alert" className="text-xs text-call-stop">{err}</p>}
      </form>
    </div>
  );
}
