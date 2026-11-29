// The loop with a scripted model: no network, no key. Checks the guarantees around the model.
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../lib/db";
import { numbersIn, allowedNumbers, ungrounded } from "../lib/copilot/grounding";
import { runCopilot, loadTranscript, type Content, type Generate } from "../lib/copilot/loop";
import { seededDb } from "./db";

let db: Db;
beforeAll(async () => { db = await seededDb(); }, 120_000);

// A fake model that plays back scripted turns and records what it was sent.
function script(turns: Content["parts"][]) {
  const seen: Content[][] = [];
  const gen: Generate = async (contents) => {
    seen.push(structuredClone(contents));
    return { role: "model", parts: turns[seen.length - 1] ?? [{ text: "done" }] };
  };
  return { gen, seen };
}
const call = (name: string, args: Record<string, unknown> = {}) => ({ functionCall: { name, args } });

describe("copilot loop", () => {
  it("runs tools, answers, and lists the tools it used", async () => {
    const { gen } = script([
      [call("compare_campaigns", { metric: "cost_per_attendee" })],
      [{ text: "Student Referrals is cheapest at ₹69 per attendee; Creator Partners is the most expensive at ₹337." }],
    ]);
    const r = await runCopilot({ db, generate: gen, conversationId: "test-conv-1", message: "Which channel has the best cost per attendee?", asOf: "2025-04-20" });
    expect(r.answer).toMatch(/₹69/);
    expect(r.based_on).toEqual(["compare_campaigns (cost_per_attendee)"]);
    expect(r.unverified_numbers).toEqual([]);
  });

  it("follow-ups see the earlier tool results", async () => {
    const { gen, seen } = script([[{ text: "The worst is Creator Partners at ₹337." }]]);
    const r = await runCopilot({ db, generate: gen, conversationId: "test-conv-1", message: "and the worst?", asOf: "2025-04-20" });
    const history = JSON.stringify(seen[0]);
    expect(history).toContain("compare_campaigns");
    expect(history).toContain("Which channel has the best");
    expect(r.unverified_numbers).toEqual([]);   // 337 came from the earlier tool result
  });

  it("catches an invented number and gives the model one chance to fix it", async () => {
    const { gen, seen } = script([
      [call("get_attendance_days")],
      [{ text: "About 700 people came on day 2 only." }],
      [{ text: "620 people came on day 2 but not on day 1." }],
    ]);
    const r = await runCopilot({ db, generate: gen, conversationId: "test-conv-2", message: "How many came on day 2 only?", asOf: "2025-04-20" });
    expect(JSON.stringify(seen[2])).toContain("do not appear in any tool result: 700");
    expect(r.answer).toBe("620 people came on day 2 but not on day 1.");
    expect(r.unverified_numbers).toEqual([]);
  });

  it("flags numbers that stay unbacked after the correction", async () => {
    const { gen } = script([[{ text: "Revenue was ₹9,87,654." }], [{ text: "Revenue was ₹9,87,654." }]]);
    const r = await runCopilot({ db, generate: gen, conversationId: "test-conv-3", message: "What was revenue?", asOf: "2025-04-20" });
    expect(r.unverified_numbers).toEqual([987654]);
  });

  it("propose_task returns a draft; nothing is written until Confirm", async () => {
    const { gen } = script([
      [call("propose_task", { title: "Move ₹30k from Paid Social to Referrals", owner: "Arjun", due: "Friday", campaign: "paid social", reason: "+38 net attendees in the Base plan" })],
      [{ text: "I've drafted the task. Confirm it on the card to save it." }],
    ]);
    const r = await runCopilot({ db, generate: gen, conversationId: "test-conv-4", message: "Create a task for that, owner Arjun, due Friday", asOf: "2025-04-20" });
    expect(r.draft_task).toMatchObject({ owner: "Arjun", due_date: "2025-04-25", campaign_id: "C02", source: "copilot" });
    expect((await db.query("select count(*)::int n from tasks"))[0]).toEqual({ n: 0 });
  });

  it("returns the model's assumptions from simulate_budget verbatim", async () => {
    const { gen } = script([
      [call("simulate_budget", { changes: [{ campaign: "C02", delta_inr: -30000 }, { campaign: "C05", delta_inr: 30000 }] })],
      [{ text: "About +38 attendees net: Referrals +164, Paid Social −126." }],
    ]);
    const r = await runCopilot({ db, generate: gen, conversationId: "test-conv-5", message: "What if we move ₹30k from paid social to referrals?", asOf: "2025-04-20" });
    expect(r.tool_assumptions.join(" ")).toMatch(/Elasticity 0.6/);
    expect(r.unverified_numbers).toEqual([]);
  });

  it("a confirmed draft stays confirmed after a reload", async () => {
    expect((await loadTranscript(db, "test-conv-4")).at(-1)).toMatchObject({ role: "model", draft_state: "open" });
    await db.query(`insert into chat_messages (conversation_id, role, content) values ('test-conv-4', 'user', $1::jsonb)`,
      [JSON.stringify({ gemini: { role: "user", parts: [{ text: '[App event, not typed by the user] The user confirmed and saved the task "x".' }] } })]);
    const t = await loadTranscript(db, "test-conv-4");
    expect(t.filter((i) => i.role === "model").at(-1)).toMatchObject({ draft_state: "confirmed" });
    expect(t.some((i) => i.role === "user" && i.text.startsWith("[App event"))).toBe(false);
  });

  it("stores a readable transcript without tool chatter", async () => {
    const t = await loadTranscript(db, "test-conv-1");
    expect(t.map((x) => x.role)).toEqual(["user", "model", "user", "model"]);
  });
});

describe("grounding", () => {
  it("ignores dates and reads ₹, %, k and lakh", () => {
    expect(numbersIn("As of 20 Apr 2025, ₹2,74,000 spent; 76% show-up; move ₹30k; 2.7 lakh")).toEqual([274000, 76, 30000, 270000]);
  });
  it("accepts percent and rounded forms of tool values", () => {
    const ok = allowedNumbers([{ show_up: 0.8594, spend: 274000 }]);
    expect(ungrounded("86% show-up, ₹2,74,000 or ₹274k", ok)).toEqual([]);
    expect(ungrounded("₹3,10,000", ok)).toEqual([310000]);
  });
});
