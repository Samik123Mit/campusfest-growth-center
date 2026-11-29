"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { resolveAsOf } from "@/lib/as-of";
import type { CopilotReply, TranscriptItem } from "@/lib/copilot/loop";
import { day } from "@/lib/format";
import { HISTORY_END } from "@/lib/metrics";

const STARTERS = [
  "Why did we miss the attendance target?",
  "Which channel has the best cost per attendee?",
  "How many people came on day 2 who did not come on day 1?",
  "What if we move ₹30k from paid social to referrals?",
  "Did nurture emails work?",
  "What is the age split of attendees?",
];

// Minimal, safe rendering of the model's markdown: **bold**, bullet lines, paragraphs. No HTML injection.
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((s, i) =>
    s.startsWith("**") && s.endsWith("**") ? <strong key={i} className="font-semibold text-ink">{s.slice(2, -2)}</strong> : <Fragment key={i}>{s}</Fragment>);
}
function Memo({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) blocks.push(<ul key={blocks.length} className="my-1.5 space-y-1 pl-4">{list.map((l, i) => <li key={i} className="list-disc marker:text-ink-4">{inline(l)}</li>)}</ul>);
    list = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)/);
    if (bullet) { list.push(bullet[1]); continue; }
    flush();
    if (!line) continue;
    const label = line.match(/^\*\*(Evidence|Assumptions?|Next step)\s*:?\*\*\s*:?\s*(.*)$/i);
    if (label) {
      const isAssumption = /^assumption/i.test(label[1]);
      blocks.push(
        <p key={blocks.length} className="mt-3 first:mt-0">
          <span className={`mr-1.5 text-[0.6875rem] font-semibold uppercase tracking-wider ${isAssumption ? "text-call-change" : "text-ink-3"}`}>{label[1]}</span>
          {inline(label[2])}
        </p>);
      continue;
    }
    blocks.push(<p key={blocks.length} className="mt-2 first:mt-0">{inline(line)}</p>);
  }
  flush();
  return <div className="text-[0.875rem] leading-relaxed text-ink-2">{blocks}</div>;
}

type Draft = { title: string; owner: string | null; due_date: string | null; campaign_id: string | null; reason: string | null };

function DraftCard({ draft, conversationId, qs, initial = "open" }: { draft: Draft; conversationId: string; qs: string; initial?: "open" | "confirmed" | "cancelled" }) {
  const [t, setT] = useState(draft);
  const [state, setState] = useState<"open" | "saving" | "saved" | "cancelled">(initial === "confirmed" ? "saved" : initial);
  const [err, setErr] = useState<string>();
  const f = "h-8 w-full rounded-sm border border-line bg-surface px-2 text-xs text-ink focus:border-accent focus:outline-none";

  if (state === "saved") return <p className="mt-3 rounded-md border border-call-scale/30 bg-call-scale-wash px-3 py-2 text-xs text-call-scale" role="status">Task saved. <Link className="font-medium underline underline-offset-2" href={`/tasks${qs}`}>Open the Tasks board</Link></p>;
  if (state === "cancelled") return <p className="mt-3 text-xs text-ink-3">Draft discarded. Nothing was saved.</p>;
  return (
    <div className="mt-3 rounded-md border border-accent/50 bg-surface p-3">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-wider text-accent">Draft task · not saved yet</p>
      <input aria-label="Task title" className={`${f} mt-2 font-medium`} value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <input aria-label="Owner" placeholder="Owner" className={f} value={t.owner ?? ""} onChange={(e) => setT({ ...t, owner: e.target.value || null })} />
        <input aria-label="Due date" type="date" className={`${f} num`} value={t.due_date ?? ""} onChange={(e) => setT({ ...t, due_date: e.target.value || null })} />
      </div>
      {t.reason && <p className="mt-2 text-xs text-ink-3">{t.reason}</p>}
      {t.campaign_id && <p className="mt-1 text-xs text-ink-3">Linked to {t.campaign_id}</p>}
      {err && <p role="alert" className="mt-2 text-xs text-call-stop">{err}</p>}
      <div className="mt-3 flex gap-2">
        <button disabled={state === "saving"} className="h-8 rounded-sm bg-ink px-3 text-xs font-medium text-white hover:opacity-85 disabled:opacity-50"
          onClick={async () => {
            setState("saving");
            const r = await api("POST", "/api/tasks", { ...t, source: "copilot" });
            if (r.error) { setErr(r.error); setState("open"); return; }
            setState("saved");
            api("POST", "/api/copilot/event", { conversationId, text: `The user confirmed and saved the task "${t.title}" (owner ${t.owner ?? "none"}, due ${t.due_date ?? "none"}).` });
          }}>{state === "saving" ? "Saving…" : "Confirm"}</button>
        <button className="h-8 px-2 text-xs text-ink-3 hover:text-ink" onClick={() => {
          setState("cancelled");
          api("POST", "/api/copilot/event", { conversationId, text: `The user cancelled the draft task "${t.title}". Nothing was saved.` });
        }}>Cancel</button>
      </div>
    </div>
  );
}

function Reply({ r, conversationId, qs, draftState }: { r: CopilotReply; conversationId: string; qs: string; draftState?: "open" | "confirmed" | "cancelled" }) {
  return (
    <div>
      <Memo text={r.answer} />
      {r.unverified_numbers.length > 0 && (
        <p className="mt-2 rounded-sm bg-call-change-wash px-2 py-1 text-xs text-call-change">
          Check before using: {r.unverified_numbers.map((n) => n.toLocaleString("en-IN")).join(", ")} did not come from a data tool.
        </p>
      )}
      {r.tool_assumptions.length > 0 && (
        <details className="mt-2 text-xs text-ink-3">
          <summary className="cursor-pointer select-none font-medium text-call-change">Model assumptions ({r.tool_assumptions.length})</summary>
          <ul className="mt-1 space-y-0.5 pl-4">{r.tool_assumptions.map((a) => <li key={a} className="list-disc">{a}</li>)}</ul>
        </details>
      )}
      {r.draft_task && <DraftCard draft={r.draft_task as Draft} conversationId={conversationId} qs={qs} initial={draftState} />}
      <p className="mt-2.5 border-t border-line-2 pt-2 text-[0.6875rem] leading-snug text-ink-3">
        Based on: {r.based_on.length ? r.based_on.join(" · ") : "no data tools (no numbers should be relied on)"} · data as of {day(r.as_of)}
      </p>
    </div>
  );
}

function newId() {
  return (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `c-${Date.now()}-${Math.random().toString(36).slice(2)}`);
}

export function Copilot({ variant = "panel", onClose }: { variant?: "panel" | "page"; onClose?: () => void }) {
  const params = useSearchParams();
  const asOf = resolveAsOf(params.get("asOf") ?? undefined);
  const qs = asOf === HISTORY_END ? "" : `?asOf=${asOf}`;
  const [conv, setConv] = useState<string>("");
  const [items, setItems] = useState<TranscriptItem[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let id = "";
    try { id = localStorage.getItem("cf-copilot-conv") ?? ""; } catch {}
    if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) { id = newId(); try { localStorage.setItem("cf-copilot-conv", id); } catch {} }
    setConv(id);
    api<TranscriptItem[]>("GET", `/api/copilot?conversation=${id}`).then((r) => r.data && setItems(r.data));
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [items, busy]);

  async function ask(text: string) {
    if (!text.trim() || busy || !conv) return;
    setErr(undefined); setBusy(true); setQ("");
    setItems((x) => [...x, { role: "user", text }]);
    const r = await api<CopilotReply>("POST", "/api/copilot", { conversationId: conv, message: text, asOf });
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    setItems((x) => [...x, { role: "model", reply: r.data! }]);
  }

  function reset() {
    const id = newId();
    try { localStorage.setItem("cf-copilot-conv", id); } catch {}
    setConv(id); setItems([]); setErr(undefined);
  }

  return (
    <div className={`flex min-h-0 flex-col ${variant === "page" ? "h-[calc(100dvh-13rem)] min-h-[32rem]" : "h-full"}`}>
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <p className="text-sm font-semibold">Copilot</p>
          <p className="text-[0.6875rem] text-ink-3">Answers only from this app&apos;s data, as of {day(asOf)}</p>
        </div>
        <div className="flex items-center gap-3">
          {items.length > 0 && <button onClick={reset} className="text-xs text-ink-3 hover:text-ink">New chat</button>}
          {onClose && <button onClick={onClose} className="h-7 rounded-sm border border-line px-2 text-xs text-ink-2 hover:border-ink-4">Close</button>}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {!items.length && (
          <div>
            <p className="text-sm text-ink-2">Ask about attendance, channels, budgets or tasks. Every number comes from a data tool, and tasks are only saved after you confirm.</p>
            <ul className="mt-4 space-y-1.5">
              {STARTERS.map((s) => (
                <li key={s}><button disabled={!conv} onClick={() => ask(s)} className="w-full disabled:opacity-60 rounded-md border border-line bg-surface px-3 py-2 text-left text-sm text-ink-2 transition-colors hover:border-ink-4 hover:text-ink">{s}</button></li>
              ))}
            </ul>
          </div>
        )}
        <ol className="space-y-5">
          {items.map((it, i) => (
            <li key={i}>
              {it.role === "user"
                ? <p className="ml-auto w-fit max-w-[90%] rounded-md bg-line-2 px-3 py-2 text-sm text-ink">{it.text}</p>
                : <Reply r={it.reply} conversationId={conv} qs={qs} draftState={it.draft_state} />}
            </li>
          ))}
          {busy && <li className="flex items-center gap-2 text-sm text-ink-3"><span className="size-1.5 animate-pulse rounded-full bg-accent" />Checking the data…</li>}
        </ol>
        {err && <p role="alert" className="mt-4 rounded-md bg-call-stop-wash px-3 py-2 text-sm text-call-stop">{err}</p>}
        <div ref={end} />
      </div>

      <form className="border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <label htmlFor={`cq-${variant}`} className="sr-only">Ask the copilot</label>
        <div className="flex items-end gap-2">
          <textarea id={`cq-${variant}`} rows={2} maxLength={2000} value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(q); } }}
            placeholder="Ask a question about the data…"
            className="min-h-[2.75rem] flex-1 resize-none rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none" />
          <button disabled={busy || !q.trim() || !conv} className="h-10 rounded-md bg-ink px-4 text-sm font-medium text-white hover:opacity-85 disabled:opacity-40">Ask</button>
        </div>
      </form>
    </div>
  );
}
