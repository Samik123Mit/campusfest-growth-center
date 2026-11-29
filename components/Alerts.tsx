"use client";

import Link from "next/link";
import { useState } from "react";
import type { Alert, Severity } from "@/lib/alerts";
import { day } from "@/lib/format";

const SEVERITY: Record<Severity, { label: string; cls: string }> = {
  act: { label: "Act now", cls: "text-call-stop bg-call-stop-wash" },
  fix: { label: "Change", cls: "text-call-change bg-call-change-wash" },
  watch: { label: "Watch", cls: "text-call-keep bg-call-keep-wash" },
};

const field = "h-9 w-full rounded-sm border border-line bg-surface px-2.5 text-sm text-ink transition-colors hover:border-ink-4 focus:border-accent focus:outline-none";

function TaskForm({ alert, asOfQs, onDone }: { alert: Alert; asOfQs: string; onDone: () => void }) {
  const [t, setT] = useState(alert.suggestion);
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("saving");
    const r = await fetch("/api/tasks", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...t, source: "alert" }),
    });
    setState(r.ok ? "saved" : ((await r.json()).error ?? "Could not save"));
  }

  if (state === "saved") {
    return (
      <p className="mt-4 text-sm text-ink-2" role="status">
        Task saved. <Link href={`/tasks${asOfQs}`} className="font-medium text-accent underline-offset-4 hover:underline">View on the Tasks board</Link>
      </p>
    );
  }
  return (
    <form onSubmit={save} className="mt-4 grid gap-3 rounded-md border border-line bg-canvas p-4 sm:grid-cols-6">
      <label className="sm:col-span-6">
        <span className="mb-1 block text-xs text-ink-3">Task</span>
        <input required maxLength={200} className={field} value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />
      </label>
      <label className="sm:col-span-3">
        <span className="mb-1 block text-xs text-ink-3">Owner</span>
        <input maxLength={80} className={field} value={t.owner ?? ""} placeholder="Unassigned" onChange={(e) => setT({ ...t, owner: e.target.value })} />
      </label>
      <label className="sm:col-span-3">
        <span className="mb-1 block text-xs text-ink-3">Due</span>
        <input type="date" required className={`${field} num`} value={t.due_date} onChange={(e) => setT({ ...t, due_date: e.target.value })} />
      </label>
      <div className="flex items-center gap-3 sm:col-span-6">
        <button type="submit" disabled={state === "saving"}
          className="h-9 rounded-sm bg-ink px-4 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-50">
          {state === "saving" ? "Saving…" : "Save task"}
        </button>
        <button type="button" onClick={onDone} className="h-9 px-2 text-sm text-ink-3 hover:text-ink">Cancel</button>
        {state !== "idle" && state !== "saving" && <p className="text-sm text-call-stop" role="alert">{state}</p>}
      </div>
    </form>
  );
}

export function Alerts({ alerts, asOf, asOfQs }: { alerts: Alert[]; asOf: string; asOfQs: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!alerts.length) {
    return (
      <p className="rounded-md border border-dashed border-line px-4 py-6 text-sm text-ink-3">
        Nothing needs attention: no decision rule is triggered as of {day(asOf)}.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line border-y border-line">
      {alerts.map((a) => (
        <li key={a.id} className="py-5">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0 max-w-3xl">
              <p className="flex flex-wrap items-center gap-2.5">
                <span className={`rounded-sm px-1.5 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wider ${SEVERITY[a.severity].cls}`}>
                  {SEVERITY[a.severity].label}
                </span>
                <span className="text-base font-medium text-ink">{a.title}</span>
              </p>
              <p className="mt-1.5 text-sm text-ink-2">{a.evidence}</p>
              <p className="mt-1 text-xs text-ink-3">Rule: {a.rule}</p>
            </div>
            {open !== a.id && (
              <button onClick={() => setOpen(a.id)}
                className="h-9 shrink-0 rounded-sm border border-line bg-surface px-3.5 text-sm font-medium text-ink transition-colors hover:border-ink-4">
                Create task
              </button>
            )}
          </div>
          {open === a.id && <TaskForm alert={a} asOfQs={asOfQs} onDone={() => setOpen(null)} />}
        </li>
      ))}
    </ul>
  );
}
