// The copilot can only be as right as its tools. These pin each brief test question at the tool level.
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../lib/db";
import { checkSql } from "../lib/copilot/sql-guard";
import { resolveDue, runTool, type ToolCtx } from "../lib/copilot/tools";
import { seededDb } from "./db";

let db: Db;
let ctx: ToolCtx;
beforeAll(async () => { db = await seededDb(); ctx = { db, asOf: "2025-04-20" }; }, 120_000);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = (name: string, args: Record<string, unknown> = {}, c = ctx) => runTool(c, name, args) as Promise<any>;

describe("test questions at the tool level", () => {
  it("Q1 why we missed: overview gap + show-up by channel", async () => {
    const o = await run("get_overview");
    expect(o.target.attendance_gap).toBe(150);
    expect(o.attendance_vs_goal).toMatch(/2050 unique attendees vs an attendance goal of 2200 \(150 short\)/);
    const s = await run("compare_campaigns", { metric: "show_up" });
    expect(s.ranking.slice(-2).map((r: { channel: string; value: number }) => [r.channel, r.value])).toEqual([["Creator Partners", 60], ["Paid Social", 59]]);
  });

  it("Q2 best and worst cost per attendee, and second worst", async () => {
    const r = await run("compare_campaigns", { metric: "cost_per_attendee" });
    expect(r.best).toEqual({ channel: "Student Referrals", value: 69 });
    expect(r.worst).toEqual({ channel: "Creator Partners", value: 337 });
    expect(r.ranking.at(-2)).toMatchObject({ channel: "Paid Social", value: 274 });
  });

  it("Q3 day 2 but not day 1 = 620", async () => {
    expect((await run("get_attendance_days")).day2_only).toBe(620);
  });

  it("Q4 ₹30k from paid social to referrals = +38 net, with assumptions", async () => {
    const r = await run("simulate_budget", { changes: [{ campaign: "paid social", delta_inr: -30000 }, { campaign: "referrals", delta_inr: 30000 }] });
    expect(r.net_change).toBe(38);
    expect(Object.fromEntries(r.per_channel_change.map((c: { channel: string; change: number }) => [c.channel, c.change]))).toEqual({ "Paid Social": -126, "Student Referrals": 164 });
    expect(r.assumptions.length).toBeGreaterThan(2);
    expect(r.budget_moves).toEqual([{ campaign_id: "C02", from_inr: 40000, to_inr: 10000 }, { campaign_id: "C05", from_inr: 55000, to_inr: 85000 }]);
  });

  it("Q5 propose_task drafts only: Friday after 20 Apr 2025 is 25 Apr, nothing is saved", async () => {
    const r = await run("propose_task", { title: "Move ₹30k from Paid Social to Referrals", owner: "Arjun", due: "Friday", campaign: "C02", reason: "+38 net attendees" });
    expect(r.draft).toBe(true);
    expect(r.task).toMatchObject({ due_date: "2025-04-25", owner: "Arjun", campaign_id: "C02", source: "copilot" });
    expect((await db.query("select count(*)::int n from tasks"))[0]).toEqual({ n: 0 });
  });

  it("Q6 schema says there is no age field", async () => {
    expect((await run("get_schema")).not_in_the_data).toContain("age");
  });

  it("Q7 nurture emails: 69% vs 68%, correlation only", async () => {
    const r = await run("get_engagement_lift", { event_type: "nurture_email_clicked" });
    expect([r.with_action.attended_pct, r.without_action.attended_pct, r.difference_pct_points]).toEqual([69, 68, 1]);
    expect(r.caution).toMatch(/Correlation/);
    expect(r.sample_too_small).toBe(false);
  });

  it("Q8 an edit to Paid Social spend shows up in the tool answer", async () => {
    await db.query("update daily_marketing set marketing_spend_inr = marketing_spend_inr + 20000 where activity_id = 'AD-C02-0310'");
    expect((await run("get_campaign", { campaign: "C02" })).spend_inr).toBe(113000);
    await db.query("select reset_data()");
  });

  it("Q9 as of 1 Mar 2025: no check-ins, launch plan", async () => {
    const o = await run("get_overview", {}, { db, asOf: "2025-03-01" });
    expect(o.unique_attendees).toBe(0);
    expect(o.target.version).toBe("Attendee launch plan");
    expect(o.projection.projected_final_attendees).toBeGreaterThan(0);
  });

  it("refuses dates outside the records", async () => {
    expect((await run("get_overview", { as_of: "2025-05-01" })).error).toMatch(/No data after/);
    expect((await run("get_overview", { as_of: "2024-12-01" })).error).toMatch(/No data before/);
  });

  it("get_campaign finds the bottleneck and compares with the cheapest channel", async () => {
    const r = await run("get_campaign", { campaign: "creators" });
    expect(r.bottleneck).toEqual({ step: "Confirmed → Came", pct: 60 });
    expect(r.cheapest_other_channel.channel).toBe("Student Referrals");
    expect(r.our_call).toBe("Change");
  });
});

describe("query_readonly", () => {
  it("answers ad-hoc questions from the clean views", async () => {
    const r = await run("query_readonly", {
      purpose: "denied check-ins",
      sql: "select count(*)::int n from v_checkins where result = 'denied' and occurred_at < cutoff('2025-04-20')",
    });
    expect(r.rows[0].n).toBeGreaterThanOrEqual(0);
    expect(r.error).toBeUndefined();
  });

  it.each([
    ["delete from tasks", /Only SELECT|not allowed/],
    ["select * from tasks", /tasks/],
    ["select * from checkins", /not queryable/],
    ["select * from orig.people", /not queryable/],
    ["select pg_sleep(10)", /not queryable/],
    ["select 1; drop table people", /one statement/],
    ["select * from people -- hi", /Comments/],
    ["select set_config('x','y',false)", /not allowed/],
    ["select * from secret_table", /not an allowed table/],
    ["with x as (select 1) insert into tasks(title) select 'a'", /not allowed/],
  ])("blocks %s", (sql, err) => {
    expect(() => checkSql(sql)).toThrow(err);
  });

  it("the database refuses writes even if the guard were bypassed", async () => {
    await expect(db.readOnly("insert into tasks (title) values ('x')")).rejects.toThrow(/read-only/i);
    expect((await db.query("select count(*)::int n from tasks"))[0]).toEqual({ n: 0 });
  });
});

describe("due dates", () => {
  it.each([
    ["Friday", "2025-04-25"], ["next Monday", "2025-04-21"], ["tomorrow", "2025-04-21"],
    ["in 3 days", "2025-04-23"], ["in 2 weeks", "2025-05-04"], ["2025-05-02", "2025-05-02"],
  ])("%s from Sun 20 Apr 2025 → %s", (p, d) => expect(resolveDue(p, "2025-04-20")).toBe(d));
});
