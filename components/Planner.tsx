"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { api } from "@/lib/api";
import { inr, int } from "@/lib/format";
import { compare, simulate, type Baseline, type Projection } from "@/lib/model";
import type { Scenario } from "@/lib/scenarios";
import { Num } from "./Num";

export type Line = { id: string; name: string; owner: string | null; planBudget: number; kind: "channel" | "bet" };
type Inputs = { budgets: Record<string, number>; elasticity: number; lift: number; walkIns: number; extras: Record<string, number> };

const input = "h-9 w-full rounded-sm border border-line bg-surface px-2.5 text-sm text-ink focus:border-accent focus:outline-none";

function fromScenario(s: Scenario, lines: Line[]): Inputs {
  return {
    budgets: Object.fromEntries(lines.map((l) => [l.id, s.budgets[l.id] ?? 0])),
    elasticity: s.elasticity, lift: s.lift, walkIns: s.walk_ins, extras: s.extras ?? {},
  };
}

export function Planner({ lines, baseline, scenarios, cap, actual2025, asOf }: {
  lines: Line[]; baseline: Baseline[]; scenarios: Scenario[]; cap: number;
  actual2025: { spend: number; attendees: number }; asOf: string;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const planInputs: Inputs = {
    budgets: Object.fromEntries(lines.map((l) => [l.id, l.planBudget])), elasticity: 0.6, lift: 0.05, walkIns: 150, extras: {},
  };
  const [x, setX] = useState<Inputs>(planInputs);
  const [loaded, setLoaded] = useState("Current plan");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>();
  const [drafts, setDrafts] = useState<{ id: string; title: string; owner: string | null; reason: string; on: boolean }[] | null>(null);

  const run = (i: Inputs) => simulate(baseline, { budgets: i.budgets, elasticity: i.elasticity, lift: i.lift, walkIns: i.walkIns, extras: i.extras });
  const p = useMemo(() => run(x), [x]); // eslint-disable-line react-hooks/exhaustive-deps
  const planP = useMemo(() => run({ ...x, budgets: planInputs.budgets }), [x.elasticity, x.lift, x.walkIns, x.extras]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = p.total_spend;
  const left = cap - total;

  function setBudget(id: string, v: number) {
    const others = total - (x.budgets[id] ?? 0);
    const clamped = Math.max(0, Math.min(Math.round(v / 1000) * 1000, cap - others)); // total never exceeds the budget in force
    setX({ ...x, budgets: { ...x.budgets, [id]: clamped } });
  }

  const changes = lines.filter((l) => (x.budgets[l.id] ?? 0) !== l.planBudget);
  const diff = compare(planP, p);

  async function save() {
    const r = await api("POST", "/api/scenarios", { name, budgets: x.budgets, elasticity: x.elasticity, lift: x.lift, walk_ins: x.walkIns, extras: x.extras });
    setMsg(r.error ? { err: r.error } : { ok: `Saved “${name}”.` });
    if (!r.error) { setLoaded(name); setName(""); start(() => router.refresh()); }
  }

  function makeDrafts() {
    const due = new Date(asOf + "T00:00:00Z"); due.setUTCDate(due.getUTCDate() + 7);
    setDrafts(changes.map((l) => {
      const now = x.budgets[l.id] ?? 0;
      const d = diff.channels.find((c) => c.campaign_id === l.id)?.delta;
      return {
        id: l.id, owner: l.owner, on: true,
        title: `${now > l.planBudget ? "Increase" : "Reduce"} ${l.name} budget from ${inr(l.planBudget)} to ${inr(now)}`,
        reason: `Planner scenario “${loaded}”: ${d != null ? `${d >= 0 ? "+" : ""}${d} projected attendees for this line` : "no 2025 history to project this line"} (elasticity ${x.elasticity}, lift ${Math.round(x.lift * 100)} pts). Due ${due.toISOString().slice(0, 10)}.`,
      };
    }));
  }

  async function createDrafts() {
    const due = new Date(asOf + "T00:00:00Z"); due.setUTCDate(due.getUTCDate() + 7);
    const chosen = drafts!.filter((d) => d.on);
    for (const d of chosen) {
      const r = await api("POST", "/api/tasks", { title: d.title, owner: d.owner, campaign_id: d.id, reason: d.reason, source: "planner", due_date: due.toISOString().slice(0, 10) });
      if (r.error) return setMsg({ err: r.error });
    }
    setDrafts(null);
    setMsg({ ok: `${chosen.length} task${chosen.length === 1 ? "" : "s"} added to the Tasks board.` });
    start(() => router.refresh());
  }

  const rowsFor = (pr: Projection) => new Map(pr.channels.map((c) => [c.campaign_id, c]));
  const byId = rowsFor(p);

  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0">
        <div className="mb-5 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-ink-3">Start from</span>
          <button onClick={() => { setX(planInputs); setLoaded("Current plan"); }} className={`h-8 rounded-sm border px-3 ${loaded === "Current plan" ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink-4"}`}>Current plan</button>
          {scenarios.map((s) => (
            <button key={s.id} onClick={() => { setX(fromScenario(s, lines)); setLoaded(s.name); }}
              className={`h-8 rounded-sm border px-3 ${loaded === s.name ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink-4"}`}>{s.name}</button>
          ))}
        </div>

        <ul className="divide-y divide-line-2 border-y border-line">
          {lines.map((l) => {
            const v = x.budgets[l.id] ?? 0;
            const c = byId.get(l.id);
            const b = baseline.find((q) => q.campaign_id === l.id);
            return (
              <li key={l.id} className="grid grid-cols-[1fr_6.5rem] gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[13rem_1fr_6.5rem_6rem] sm:items-center">
                <div>
                  <p className="text-sm font-medium text-ink">{l.name}</p>
                  <p className="text-xs text-ink-3">{b ? `2025: ${inr(b.spend)} → ${int(b.attended)} came` : l.kind === "bet" ? "New in 2026 · cost only" : "No 2025 history"}</p>
                </div>
                <input type="range" min={0} max={cap} step={1000} value={v} aria-label={`${l.name} budget`}
                  onChange={(e) => setBudget(l.id, Number(e.target.value))}
                  className="order-3 col-span-2 w-full accent-[var(--color-accent)] sm:order-none sm:col-span-1" />
                <input type="number" min={0} step={1000} value={v} aria-label={`${l.name} budget in rupees`}
                  onChange={(e) => setBudget(l.id, Number(e.target.value))} className={`${input} num text-right`} />
                <p className="num hidden text-right text-sm sm:block" title="Projected attendees from this line">
                  {c ? <><span className="text-ink">{int(c.attended_new)}</span> <span className="text-xs text-ink-3">people</span></> : <span className="text-ink-4">–</span>}
                </p>
              </li>
            );
          })}
        </ul>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <label><span className="mb-1 block text-xs text-ink-3">Elasticity</span>
            <input type="number" min={0} max={1.5} step={0.05} value={x.elasticity} className={`${input} num`} onChange={(e) => setX({ ...x, elasticity: Math.min(1.5, Math.max(0, Number(e.target.value))) })} /></label>
          <label><span className="mb-1 block text-xs text-ink-3">Show-up lift (points)</span>
            <input type="number" min={-50} max={50} step={1} value={Math.round(x.lift * 100)} className={`${input} num`} onChange={(e) => setX({ ...x, lift: Math.min(50, Math.max(-50, Number(e.target.value))) / 100 })} /></label>
          <label><span className="mb-1 block text-xs text-ink-3">Walk-ins</span>
            <input type="number" min={0} step={10} value={x.walkIns} className={`${input} num`} onChange={(e) => setX({ ...x, walkIns: Math.max(0, Math.round(Number(e.target.value))) })} /></label>
        </div>
        {Object.keys(x.extras).length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs text-ink-3">New initiatives (net new attendees, an assumption)</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {Object.entries(x.extras).map(([k, v]) => (
                <label key={k}><span className="mb-1 block truncate text-xs text-ink-2">{k}</span>
                  <input type="number" min={0} step={10} value={v} className={`${input} num`} onChange={(e) => setX({ ...x, extras: { ...x.extras, [k]: Math.max(0, Math.round(Number(e.target.value))) } })} /></label>
              ))}
            </div>
          </div>
        )}
        <p className="mt-5 max-w-3xl text-sm text-ink-2">
          <span className="font-medium text-ink">How the projection works.</span> Each channel&apos;s 2025 confirmed sign-ups grow with spend, but with diminishing returns (new ÷ 2025 spend, raised to the elasticity); then its 2025 show-up rate plus the lift, capped at 95%, turns sign-ups into people who come. Walk-ins and new initiatives are added on top.
        </p>
      </div>

      <aside className="xl:sticky xl:top-20 xl:self-start">
        <div className="rounded-lg border border-line bg-surface p-5 shadow-float">
          <p className="text-sm text-ink-3">Projected people who come</p>
          <Num value={p.total_attendees} className="mt-1 block text-3xl font-semibold" />
          <p className="mt-2 text-sm text-ink-2">
            vs <span className="num">{int(actual2025.attendees)}</span> in 2025 ·{" "}
            <span className={`num font-medium ${p.total_attendees >= actual2025.attendees ? "text-call-scale" : "text-call-stop"}`}>
              {p.total_attendees >= actual2025.attendees ? "+" : ""}{int(p.total_attendees - actual2025.attendees)}
            </span>
          </p>
          <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4">
            <div><dt className="text-xs text-ink-3">Cost per person</dt><dd><Num value={p.cost_per_attendee} as="inr" className="text-lg font-semibold" /></dd></div>
            <div><dt className="text-xs text-ink-3">Budget left</dt><dd><Num value={left} as="inr" className={`text-lg font-semibold ${left < 0 ? "text-call-stop" : ""}`} /></dd>
              <dd className="text-xs text-ink-3">of <span className="num">{inr(cap)}</span> in force</dd></div>
          </dl>
          {changes.length > 0 && (
            <p className="mt-4 border-t border-line pt-4 text-sm text-ink-2">
              Against the current plan: <span className={`num font-medium ${diff.net >= 0 ? "text-call-scale" : "text-call-stop"}`}>{diff.net >= 0 ? "+" : ""}{diff.net}</span> people
              {diff.channels.length > 0 && <span className="block text-xs text-ink-3">{diff.channels.map((c) => `${c.campaign_name} ${c.delta >= 0 ? "+" : ""}${c.delta}`).join(" · ")}</span>}
            </p>
          )}
          <div className="mt-5 flex gap-2 border-t border-line pt-4">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Scenario name" className={input} />
            <button disabled={!name.trim()} onClick={save} className="h-9 shrink-0 rounded-sm bg-ink px-3.5 text-sm font-medium text-white hover:opacity-85 disabled:opacity-40">Save</button>
          </div>
          <button disabled={!changes.length} onClick={makeDrafts}
            className="mt-2 h-9 w-full rounded-sm border border-line bg-surface text-sm font-medium hover:border-ink-4 disabled:opacity-40">
            Turn changes into tasks{changes.length ? ` (${changes.length})` : ""}
          </button>
          {msg && <p role={msg.err ? "alert" : "status"} className={`mt-3 text-sm ${msg.err ? "text-call-stop" : "text-call-scale"}`}>{msg.err ?? msg.ok}</p>}
        </div>

        {drafts && (
          <div className="mt-4 rounded-lg border border-accent bg-surface p-5">
            <p className="text-sm font-semibold">Draft tasks</p>
            <p className="mb-3 text-xs text-ink-3">Nothing is saved until you confirm.</p>
            <ul className="space-y-3">
              {drafts.map((d, i) => (
                <li key={d.id} className="flex gap-2.5 text-sm">
                  <input type="checkbox" checked={d.on} aria-label={`Include: ${d.title}`} className="mt-1 accent-[var(--color-accent)]"
                    onChange={(e) => setDrafts(drafts.map((q, j) => (j === i ? { ...q, on: e.target.checked } : q)))} />
                  <div><p className="text-ink">{d.title}</p><p className="text-xs text-ink-3">{d.owner ?? "Unassigned"} · {d.reason}</p></div>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex gap-2">
              <button onClick={createDrafts} className="h-9 rounded-sm bg-ink px-3.5 text-sm font-medium text-white hover:opacity-85">Confirm and create</button>
              <button onClick={() => setDrafts(null)} className="h-9 px-2 text-sm text-ink-3 hover:text-ink">Cancel</button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

export function ScenarioTable({ rows }: { rows: { name: string; spend: number; attendees: number; cost: number | null; elasticity: string; lift: string; walkIns: string; extras: string }[] }) {
  const best = Math.min(...rows.map((r) => r.cost ?? Infinity));
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-ink-3">
            {["Scenario", "Spend", "People who come", "Cost per person", "Elasticity", "Show-up lift", "Walk-ins", "New initiatives"].map((h, i) => (
              <th key={h} scope="col" className={`py-2.5 font-normal ${i ? "text-right" : "text-left"}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-line-2">
              <td className="py-2.5 font-medium text-ink">{r.name}</td>
              <td className="num py-2.5 text-right">{inr(r.spend)}</td>
              <td className="num py-2.5 text-right font-medium">{int(r.attendees)}</td>
              <td className={`num py-2.5 text-right ${r.cost === best ? "font-semibold text-call-scale" : ""}`}>{inr(r.cost)}</td>
              <td className="num py-2.5 text-right text-ink-2">{r.elasticity}</td>
              <td className="num py-2.5 text-right text-ink-2">{r.lift}</td>
              <td className="num py-2.5 text-right text-ink-2">{r.walkIns}</td>
              <td className="num py-2.5 text-right text-ink-2">{r.extras}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-ink-3">2025 actual is measured; every other row is a projection from the planning model.</p>
    </div>
  );
}
