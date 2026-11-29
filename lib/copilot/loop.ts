// The copilot loop: model ↔ tools until a final answer, then a grounding check on every number.
// The model client is injected so tests can run without a network or an API key.
import type { Db } from "../db";
import { allowedNumbers, ungrounded } from "./grounding";
import { systemPrompt } from "./prompt";
import { runTool } from "./tools";

export type Part = {
  text?: string; thought?: boolean; thoughtSignature?: string;
  functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name?: string; response?: Record<string, unknown> };
};
export type Content = { role: "user" | "model"; parts: Part[] };
export type Generate = (contents: Content[], system: string) => Promise<Content>;

export type ToolUse = { name: string; args: Record<string, unknown>; result: Record<string, unknown> };
export type CopilotReply = {
  answer: string; as_of: string;
  based_on: string[];                 // tools actually called this turn, with their key arguments
  tool_assumptions: string[];         // assumptions returned by tools (model inputs), shown verbatim
  draft_task: Record<string, unknown> | null;
  unverified_numbers: number[];       // numbers in the answer no tool returned (after one correction round)
  tools: { name: string; args: Record<string, unknown>; error?: string }[];
};

const MAX_STEPS = 8;
const HISTORY_ROWS = 40;
const STORE_LIMIT = 12_000;

export class CopilotError extends Error {}

type Row = { role: string; content: { gemini: Content; meta?: CopilotReply } };

async function loadHistory(db: Db, conversationId: string): Promise<Content[]> {
  const rows = (await db.query<Row>(
    "select role, content from chat_messages where conversation_id = $1 order by id desc limit $2", [conversationId, HISTORY_ROWS])).reverse();
  const contents = rows.map((r) => r.content.gemini);
  // History must start at a user text turn, not mid tool exchange.
  const start = contents.findIndex((c) => c.role === "user" && c.parts.some((p) => p.text));
  return start < 0 ? [] : contents.slice(start);
}

function shrinkForStorage(c: Content): Content {
  return {
    ...c,
    parts: c.parts.map((p) => {
      if (!p.functionResponse) return p;
      const s = JSON.stringify(p.functionResponse.response);
      return s.length <= STORE_LIMIT ? p : { functionResponse: { ...p.functionResponse, response: { truncated: true, preview: s.slice(0, STORE_LIMIT) } } };
    }),
  };
}

function label(t: ToolUse) {
  const keys = ["metric", "campaign", "event_type", "grain", "scenario", "status", "as_of"];
  const bits = keys.filter((k) => t.args[k] != null).map((k) => String(t.args[k]));
  if (t.name === "simulate_budget" && Array.isArray(t.args.changes)) {
    bits.unshift((t.args.changes as Record<string, unknown>[]).map((c) => `${c.campaign} ${c.delta_inr ?? c.new_budget_inr}`).join(", "));
  }
  if (t.name === "query_readonly") bits.push(String(t.args.purpose ?? "ad-hoc query"));
  return `${t.name}${bits.length ? ` (${bits.join(", ")})` : ""}`;
}

export async function runCopilot(o: { db: Db; generate: Generate; conversationId: string; message: string; asOf: string }): Promise<CopilotReply> {
  const history = await loadHistory(o.db, o.conversationId);
  const turn: Content[] = [{ role: "user", parts: [{ text: o.message }] }];
  const uses: ToolUse[] = [];
  const system = systemPrompt(o.asOf);
  let corrected = false;
  let answer = "";
  let bad: number[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const reply = await o.generate([...history, ...turn], system);
    const parts = reply.parts ?? [];
    turn.push({ role: "model", parts });
    const calls = parts.filter((p) => p.functionCall?.name);

    if (calls.length) {
      const responses: Part[] = [];
      for (const p of calls) {
        const { name, args = {}, id } = p.functionCall!;
        const result = (await runTool({ db: o.db, asOf: o.asOf }, name!, args)) as Record<string, unknown>;
        uses.push({ name: name!, args, result });
        responses.push({ functionResponse: { id, name, response: result } });
      }
      turn.push({ role: "user", parts: responses });
      continue;
    }

    answer = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
    // Numbers may come from any tool result in this conversation, or from the user's own words.
    const allTurns = [...history, ...turn];
    const toolOutputs = allTurns.flatMap((c) => c.parts.filter((p) => p.functionResponse).map((p) => p.functionResponse!.response));
    // Only the person's own words count; the automatic correction and app events quote numbers too.
    const userText = allTurns.filter((c) => c.role === "user").flatMap((c) => c.parts.map((p) => p.text ?? ""))
      .filter((t) => !/^\[(Automatic check|App event)/.test(t));
    bad = ungrounded(answer, allowedNumbers(toolOutputs, userText));
    if (bad.length && !corrected) {
      corrected = true;
      turn.push({ role: "user", parts: [{ text: `[Automatic check, not from the user] These numbers in your answer do not appear in any tool result: ${bad.join(", ")}. Do not compute numbers yourself. Call a tool that returns them, or remove them, and rewrite the answer.` }] });
      continue;
    }
    break;
  }
  if (!answer) answer = "I couldn't finish that within the allowed number of steps. Try asking a narrower question.";

  const proposal = [...uses].reverse().find((u) => u.name === "propose_task" && u.result.draft);
  const reply: CopilotReply = {
    answer, as_of: o.asOf,
    based_on: [...new Set(uses.filter((u) => !u.result.error).map(label))],
    tool_assumptions: [...new Set(uses.flatMap((u) => {
      const r = u.result as { assumptions?: string[]; projection?: { assumptions?: string[] } };
      return [...(r.assumptions ?? []), ...(r.projection?.assumptions ?? [])];
    }))],
    draft_task: proposal ? (proposal.result.task as Record<string, unknown>) : null,
    unverified_numbers: bad,
    tools: uses.map((u) => ({ name: u.name, args: u.args, error: typeof u.result.error === "string" ? u.result.error : undefined })),
  };

  // Persist the whole turn (tool exchanges included) so follow-ups have context; the last row carries the reply.
  for (let i = 0; i < turn.length; i++) {
    const c = turn[i];
    const isResponse = c.parts.some((p) => p.functionResponse);
    const meta = i === turn.length - 1 && c.role === "model" ? reply : undefined;
    await o.db.query("insert into chat_messages (conversation_id, role, content) values ($1, $2, $3::jsonb)",
      [o.conversationId, isResponse ? "tool" : c.role, JSON.stringify({ gemini: shrinkForStorage(c), meta })]);
  }
  return reply;
}

export type DraftState = "open" | "confirmed" | "cancelled";
export type TranscriptItem = { role: "user"; text: string } | { role: "model"; reply: CopilotReply; draft_state?: DraftState };

// Past turns for the UI: user messages and final replies only (no tool exchanges or app events).
export async function loadTranscript(db: Db, conversationId: string): Promise<TranscriptItem[]> {
  const rows = await db.query<Row>("select role, content from chat_messages where conversation_id = $1 order by id", [conversationId]);
  const items: TranscriptItem[] = [];
  for (const r of rows) {
    // App events record what the user did with the latest draft, so a reload never re-offers a saved task.
    const text = r.content.gemini.parts[0]?.text ?? "";
    if (r.role === "user" && text.startsWith("[App event")) {
      const last = [...items].reverse().find((i) => i.role === "model" && i.reply.draft_task);
      if (last && last.role === "model") last.draft_state = /confirmed/.test(text) ? "confirmed" : "cancelled";
      continue;
    }
    items.push(...toItems(r));
  }
  return items;
}

function toItems(r: Row): TranscriptItem[] {
  if (r.role === "user" && r.content.gemini.parts.some((p) => p.text) && !/^\[(Automatic check|App event)/.test(r.content.gemini.parts[0].text ?? "")) {
    return [{ role: "user", text: r.content.gemini.parts.map((p) => p.text ?? "").join("") }];
  }
  if (r.content.meta) return [{ role: "model", reply: r.content.meta, draft_state: r.content.meta.draft_task ? "open" : undefined }];
  return [];
}
