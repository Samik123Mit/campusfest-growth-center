"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { api } from "@/lib/api";
import { inr } from "@/lib/format";
import type { Rule } from "@/lib/rules";

const field = "h-9 w-full rounded-sm border border-line bg-surface px-2.5 text-sm text-ink transition-colors hover:border-ink-4 focus:border-accent focus:outline-none";
const btn = "h-9 rounded-sm bg-ink px-3.5 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-50";
const ghost = "h-9 rounded-sm border border-line bg-surface px-3.5 text-sm font-medium text-ink hover:border-ink-4 disabled:opacity-50";

function useRefresh() {
  const router = useRouter();
  const [, start] = useTransition();
  return () => start(() => router.refresh());
}

function Card({ title, help, children }: { title: string; help: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-5">
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mb-4 mt-0.5 text-sm text-ink-3">{help}</p>
      {children}
    </div>
  );
}

function Status({ msg }: { msg?: { ok?: string; err?: string } }) {
  if (!msg) return null;
  return <p role={msg.err ? "alert" : "status"} className={`mt-3 text-sm ${msg.err ? "text-call-stop" : "text-call-scale"}`}>{msg.err ?? msg.ok}</p>;
}

const L = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block"><span className="mb-1 block text-xs text-ink-3">{label}</span>{children}</label>
);

export function EditSpend({ channels }: { channels: { id: string; name: string }[] }) {
  const refresh = useRefresh();
  const [c, setC] = useState("C02");
  const [d, setD] = useState("2025-03-10");
  const [row, setRow] = useState<{ activity_id: string; marketing_spend_inr: number; original: number | null } | null>();
  const [v, setV] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>();

  async function look() {
    setMsg(undefined);
    const r = await api<typeof row>("GET", `/api/data?what=spend&campaign_id=${c}&date=${d}`);
    if (r.error) return setMsg({ err: r.error });
    setRow(r.data ?? null);
    setV(r.data ? String(r.data.marketing_spend_inr) : "");
    if (!r.data) setMsg({ err: "No marketing record for that channel on that day." });
  }
  async function save() {
    const r = await api("POST", "/api/data", { action: "set_spend", activity_id: row!.activity_id, marketing_spend_inr: v });
    if (r.error) return setMsg({ err: r.error });
    setMsg({ ok: `Saved: ${row!.activity_id} is now ${inr(Number(v))}. Every page and the copilot use the new number.` });
    setRow({ ...row!, marketing_spend_inr: Number(v) });
    refresh();
  }
  return (
    <Card title="Change a day's spend" help="Whole rupees, net of credits. Negative values are credits.">
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        <L label="Channel">
          <select className={field} value={c} onChange={(e) => { setC(e.target.value); setRow(undefined); }}>
            {channels.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </L>
        <L label="Day"><input type="date" min="2025-01-15" max="2025-04-20" className={`${field} num`} value={d} onChange={(e) => { setD(e.target.value); setRow(undefined); }} /></L>
        <button className={ghost} onClick={look}>Look up</button>
      </div>
      {row && (
        <div className="mt-4 grid grid-cols-[1fr_auto] items-end gap-2">
          <L label={`Spend for ${row.activity_id} (original ${inr(row.original)})`}>
            <input type="number" step={1} className={`${field} num`} value={v} onChange={(e) => setV(e.target.value)} />
          </L>
          <button className={btn} onClick={save}>Save</button>
        </div>
      )}
      <Status msg={msg} />
    </Card>
  );
}

export function AddCheckin() {
  const refresh = useRefresh();
  const [f, setF] = useState({ person_id: "", registration_id: "", occurred_at: "2025-04-13T12:00", result: "admitted", verification: "verified" });
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>();
  return (
    <Card title="Add a check-in" help="Counts as real attendance only if admitted, verified and the person is external. Leave the registration empty for a walk-in.">
      <form className="grid gap-2.5" onSubmit={async (e) => {
        e.preventDefault();
        const r = await api<{ event_id: string }>("POST", "/api/data", { action: "add_checkin", ...f });
        if (r.error) return setMsg({ err: r.error });
        setMsg({ ok: `Saved check-in ${r.data!.event_id}.` });
        refresh();
      }}>
        <div className="grid grid-cols-2 gap-2">
          <L label="Person ID"><input required placeholder="E0001" className={`${field} num`} value={f.person_id} onChange={(e) => setF({ ...f, person_id: e.target.value.trim() })} /></L>
          <L label="Registration ID (optional)"><input placeholder="R0001" className={`${field} num`} value={f.registration_id} onChange={(e) => setF({ ...f, registration_id: e.target.value.trim() })} /></L>
        </div>
        <L label="Time (India)"><input required type="datetime-local" className={`${field} num`} value={f.occurred_at} onChange={(e) => setF({ ...f, occurred_at: e.target.value })} /></L>
        <div className="grid grid-cols-2 gap-2">
          <L label="Result"><select className={field} value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })}>{["admitted", "denied", "pending"].map((x) => <option key={x}>{x}</option>)}</select></L>
          <L label="Verification"><select className={field} value={f.verification} onChange={(e) => setF({ ...f, verification: e.target.value })}>{["verified", "unverified"].map((x) => <option key={x}>{x}</option>)}</select></L>
        </div>
        <div><button className={btn}>Add check-in</button></div>
      </form>
      <Status msg={msg} />
    </Card>
  );
}

export function SetStatus() {
  const refresh = useRefresh();
  const [id, setId] = useState("R0001");
  const [found, setFound] = useState<{ person_name: string; person_id: string; campaign_name: string; latest_status: string } | null>();
  const [status, setStatus] = useState("confirmed");
  const [at, setAt] = useState("2025-04-01T18:00");
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>();
  return (
    <Card title="Change a registration status" help="Adds a new status version with its own time. The latest version on or before the as-of date wins; history is never overwritten.">
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <L label="Registration ID"><input className={`${field} num`} value={id} onChange={(e) => { setId(e.target.value.trim()); setFound(undefined); }} /></L>
        <button className={ghost} onClick={async () => {
          setMsg(undefined);
          const r = await api<typeof found>("GET", `/api/data?what=registration&registration_id=${encodeURIComponent(id)}`);
          if (r.error) return setMsg({ err: r.error });
          setFound(r.data ?? null);
          if (!r.data) setMsg({ err: `No registration ${id}.` });
        }}>Look up</button>
      </div>
      {found && (
        <>
          <p className="mt-3 text-sm text-ink-2">{found.person_name} ({found.person_id}) · {found.campaign_name} · now <span className="font-medium text-ink">{found.latest_status}</span></p>
          <div className="mt-3 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <L label="New status"><select className={field} value={status} onChange={(e) => setStatus(e.target.value)}>{["interested", "confirmed", "cancelled", "waitlisted"].map((x) => <option key={x}>{x}</option>)}</select></L>
            <L label="Effective (India)"><input type="datetime-local" className={`${field} num`} value={at} onChange={(e) => setAt(e.target.value)} /></L>
            <button className={btn} onClick={async () => {
              const r = await api<{ history_id: string }>("POST", "/api/data", { action: "set_status", registration_id: id, status, effective_at: at });
              if (r.error) return setMsg({ err: r.error });
              setMsg({ ok: `Saved ${r.data!.history_id}: ${id} is ${status} from ${at.replace("T", " ")}.` });
              refresh();
            }}>Save</button>
          </div>
        </>
      )}
      <Status msg={msg} />
    </Card>
  );
}

export function ResetButton({ edited }: { edited: number }) {
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button disabled={busy} className={`${ghost} border-call-stop/40 text-call-stop hover:border-call-stop`} onClick={async () => {
        if (!confirm("Reset all source data and decision rules to the original dataset? Tasks, plans and scenarios are kept.")) return;
        setBusy(true);
        const r = await api("POST", "/api/data/reset");
        setBusy(false);
        setMsg(r.error ? { err: r.error } : { ok: "Original data restored." });
        refresh();
      }}>{busy ? "Resetting…" : "Reset to original data"}</button>
      <span className="text-sm text-ink-3">{edited ? `${edited} row${edited === 1 ? "" : "s"} differ from the original dataset.` : "The data matches the original dataset."}</span>
      <Status msg={msg} />
    </div>
  );
}

const LABELS: Record<string, string> = {
  cost_per_attendee_gt: "₹ per attendee above", cost_per_attendee_lt: "₹ per attendee below", show_up_gte: "Show-up at least",
  show_up_lt: "Show-up below", scale: "Scale up at", change_from: "Change from", change_to: "Change up to",
  stop_below: "Stop below", stop_above: "Stop above", alarm_ratio: "Alarm below (share of pace)",
  checkpoint_weeks_before_event: "Checkpoint (weeks before event)",
};

function RuleRow({ rule }: { rule: Rule }) {
  const refresh = useRefresh();
  const editable = Object.entries(rule.params).filter(([, v]) => typeof v === "number" || v === null);
  const [vals, setVals] = useState(Object.fromEntries(editable.map(([k, v]) => [k, v == null ? "" : String(v)])));
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>();
  return (
    <li className="grid gap-3 py-4 lg:grid-cols-[14rem_1fr_auto] lg:items-end">
      <div>
        <p className="font-medium text-ink">{rule.name}</p>
        <p className="text-xs text-ink-3">{rule.metric}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        {editable.map(([k]) => (
          <label key={k} className="w-40">
            <span className="mb-1 block text-xs text-ink-3">{LABELS[k] ?? k}</span>
            <input type="number" step="any" min={0} className={`${field} num`} value={vals[k]} placeholder="none"
              onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button className={ghost} onClick={async () => {
          const r = await api("PATCH", `/api/rules/${rule.id}`, { params: vals });
          setMsg(r.error ? { err: r.error } : { ok: "Saved" });
          if (!r.error) refresh();
        }}>Save</button>
      </div>
      {msg && <div className="lg:col-span-3"><Status msg={msg} /></div>}
      {rule.description && <p className="text-xs text-ink-3 lg:col-span-3">{rule.description}</p>}
    </li>
  );
}

export function RulesEditor({ rules }: { rules: Rule[] }) {
  return <ul className="divide-y divide-line border-y border-line">{rules.map((r) => <RuleRow key={r.id} rule={r} />)}</ul>;
}
