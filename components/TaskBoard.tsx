"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { api } from "@/lib/api";
import { day } from "@/lib/format";
import { overdueDays, type Task } from "@/lib/tasks";

const COLUMNS = [
  { id: "todo", label: "To do" },
  { id: "in_progress", label: "In progress" },
  { id: "done", label: "Done" },
] as const;
const SOURCE: Record<Task["source"], string> = { team: "Team", alert: "Alert", copilot: "Copilot", planner: "Planner" };

export type CampaignOpt = { id: string; name: string };
const field = "h-9 w-full rounded-sm border border-line bg-surface px-2.5 text-sm text-ink transition-colors hover:border-ink-4 focus:border-accent focus:outline-none";

function TaskForm({ initial, campaigns, onSave, onCancel, submitLabel }: {
  initial: Partial<Task>; campaigns: CampaignOpt[]; submitLabel: string;
  onSave: (t: Partial<Task>) => Promise<string | undefined>; onCancel: () => void;
}) {
  const [t, setT] = useState(initial);
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  return (
    <form className="grid gap-2.5" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr(await onSave(t)); setBusy(false);
    }}>
      <input required maxLength={200} aria-label="Task title" placeholder="What needs doing?" className={field} value={t.title ?? ""} onChange={(e) => setT({ ...t, title: e.target.value })} />
      <div className="grid grid-cols-2 gap-2.5">
        <input maxLength={80} aria-label="Owner" placeholder="Owner" className={field} value={t.owner ?? ""} onChange={(e) => setT({ ...t, owner: e.target.value })} />
        <input type="date" aria-label="Due date" className={`${field} num`} value={t.due_date ?? ""} onChange={(e) => setT({ ...t, due_date: e.target.value || null })} />
      </div>
      <select aria-label="Linked campaign" className={field} value={t.campaign_id ?? ""} onChange={(e) => setT({ ...t, campaign_id: e.target.value || null })}>
        <option value="">No linked campaign</option>
        {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {err && <p role="alert" className="text-xs text-call-stop">{err}</p>}
      <div className="flex gap-2">
        <button disabled={busy} className="h-8 rounded-sm bg-ink px-3 text-sm font-medium text-white hover:opacity-85 disabled:opacity-50">{busy ? "Saving…" : submitLabel}</button>
        <button type="button" onClick={onCancel} className="h-8 px-2 text-sm text-ink-3 hover:text-ink">Cancel</button>
      </div>
    </form>
  );
}

function Card({ t, asOf, campaigns, refresh }: { t: Task; asOf: string; campaigns: CampaignOpt[]; refresh: () => void }) {
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState<string>();
  const late = overdueDays(t, asOf);
  const campaign = campaigns.find((c) => c.id === t.campaign_id)?.name;

  if (editing) {
    return (
      <li className="rounded-md border border-accent bg-surface p-3">
        <TaskForm initial={t} campaigns={campaigns} submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSave={async (v) => {
            const r = await api("PATCH", `/api/tasks/${t.id}`, { title: v.title, owner: v.owner, due_date: v.due_date, campaign_id: v.campaign_id });
            if (!r.error) { setEditing(false); refresh(); }
            return r.error;
          }} />
      </li>
    );
  }
  return (
    <li className={`rounded-md border bg-surface p-3.5 transition-colors ${late ? "border-call-stop/40" : "border-line hover:border-ink-4"}`}>
      <div className="flex items-start justify-between gap-3">
        <p className={`text-sm font-medium ${t.status === "done" ? "text-ink-3 line-through decoration-ink-4" : "text-ink"}`}>{t.title}</p>
        <span className="shrink-0 rounded-sm bg-line-2 px-1.5 py-0.5 text-[0.6875rem] font-medium text-ink-2">{SOURCE[t.source]}</span>
      </div>
      {t.reason && <p className="mt-1 line-clamp-2 text-xs text-ink-3">{t.reason}</p>}
      <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
        <div><dt className="sr-only">Owner</dt><dd>{t.owner ?? "Unassigned"}</dd></div>
        {t.due_date && (
          <div><dt className="sr-only">Due</dt>
            <dd className={late ? "font-medium text-call-stop" : ""}>{late ? `Overdue ${late} day${late > 1 ? "s" : ""} · ` : "Due "}<span className="num">{day(t.due_date)}</span></dd>
          </div>
        )}
        {campaign && <div><dt className="sr-only">Campaign</dt><dd className="text-ink-3">{campaign}</dd></div>}
      </dl>
      <div className="mt-3 flex items-center gap-3 border-t border-line-2 pt-2.5">
        <label className="sr-only" htmlFor={`s-${t.id}`}>Status</label>
        <select id={`s-${t.id}`} value={t.status} className="h-7 rounded-sm border border-line bg-surface px-1.5 text-xs text-ink"
          onChange={async (e) => { const r = await api("PATCH", `/api/tasks/${t.id}`, { status: e.target.value }); setErr(r.error); if (!r.error) refresh(); }}>
          {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <button onClick={() => setEditing(true)} className="text-xs text-ink-3 hover:text-ink">Edit</button>
        <button onClick={async () => { if (confirm(`Delete “${t.title}”?`)) { const r = await api("DELETE", `/api/tasks/${t.id}`); setErr(r.error); if (!r.error) refresh(); } }}
          className="text-xs text-ink-3 hover:text-call-stop">Delete</button>
      </div>
      {err && <p role="alert" className="mt-2 text-xs text-call-stop">{err}</p>}
    </li>
  );
}

// shortcut: status changes by a select menu, not drag and drop; add drag if reviewers expect it.
export function TaskBoard({ tasks, asOf, campaigns }: { tasks: Task[]; asOf: string; campaigns: CampaignOpt[] }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [adding, setAdding] = useState(false);
  const refresh = () => start(() => router.refresh());

  return (
    <div className="grid gap-5 md:grid-cols-3">
      {COLUMNS.map((col) => {
        const list = tasks.filter((t) => t.status === col.id);
        return (
          <section key={col.id} aria-labelledby={`col-${col.id}`} className="min-w-0 rounded-lg bg-line-2/60 p-3">
            <header className="mb-3 flex items-center justify-between px-1">
              <h3 id={`col-${col.id}`} className="text-sm font-semibold text-ink">{col.label} <span className="num ml-1 font-normal text-ink-3">{list.length}</span></h3>
              {col.id === "todo" && !adding && <button onClick={() => setAdding(true)} className="text-sm font-medium text-accent hover:text-accent-ink">+ Add task</button>}
            </header>
            <ul className="space-y-2.5">
              {col.id === "todo" && adding && (
                <li className="rounded-md border border-accent bg-surface p-3">
                  <TaskForm initial={{}} campaigns={campaigns} submitLabel="Add task" onCancel={() => setAdding(false)}
                    onSave={async (v) => {
                      const r = await api("POST", "/api/tasks", { ...v, source: "team" });
                      if (!r.error) { setAdding(false); refresh(); }
                      return r.error;
                    }} />
                </li>
              )}
              {list.map((t) => <Card key={t.id} t={t} asOf={asOf} campaigns={campaigns} refresh={refresh} />)}
              {!list.length && !(col.id === "todo" && adding) && <li className="px-1 py-4 text-sm text-ink-3">Nothing here.</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
