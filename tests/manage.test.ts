import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../lib/db";
import { loadAlerts } from "../lib/alerts";
import { loadPace } from "../lib/pace";
import { overdueDays, taskStore, validateTask } from "../lib/tasks";
import { seededDb } from "./db";

let db: Db;
beforeAll(async () => { db = await seededDb(); }, 120_000);

describe("tasks", () => {
  it("creates, updates, lists and deletes", async () => {
    const s = taskStore(db);
    const t = await s.create(validateTask({ title: "Cut Paid Social", owner: "Arjun Verma", due_date: "2025-04-25", campaign_id: "C02", source: "alert" }));
    expect(t).toMatchObject({ title: "Cut Paid Social", status: "todo", source: "alert", due_date: "2025-04-25", campaign_id: "C02" });
    const u = await s.update(t.id, validateTask({ status: "in_progress" }, true));
    expect(u.status).toBe("in_progress");
    expect((await s.list({ campaign_id: "C02" })).map((x) => x.id)).toContain(t.id);
    await s.remove(t.id);
    expect(await s.list({ campaign_id: "C02" })).toHaveLength(0);
  });

  it("rejects bad input at the boundary", async () => {
    expect(() => validateTask({})).toThrow(/title is required/);
    expect(() => validateTask({ title: "x", status: "archived" })).toThrow(/status/);
    expect(() => validateTask({ title: "x", due_date: "Friday" })).toThrow(/due_date/);
    expect(() => validateTask({ title: "x", campaign_id: "C02; drop table tasks" })).toThrow(/campaign_id/);
    await expect(taskStore(db).create(validateTask({ title: "x", campaign_id: "C99" }))).rejects.toThrow(/No campaign/);
  });

  it("accepts the new bets as campaigns", async () => {
    const t = await taskStore(db).create(validateTask({ title: "Draft reminder copy", campaign_id: "B01" }));
    expect(t.campaign_id).toBe("B01");
  });

  it("counts overdue days against the as-of date; done tasks are never overdue", () => {
    expect(overdueDays({ due_date: "2025-04-15", status: "todo" }, "2025-04-20")).toBe(5);
    expect(overdueDays({ due_date: "2025-04-25", status: "todo" }, "2025-04-20")).toBe(0);
    expect(overdueDays({ due_date: "2025-04-15", status: "done" }, "2025-04-20")).toBe(0);
    expect(overdueDays({ due_date: null, status: "todo" }, "2025-04-20")).toBe(0);
  });
});

describe("alerts", () => {
  it("after the event: Paid Social must act (Stop), Creators should fix (Change), nothing else", async () => {
    const a = await loadAlerts(db, "2025-04-20");
    expect(a.map((x) => [x.id, x.severity])).toEqual([["channel-C02", "act"], ["channel-C03", "fix"]]);
    expect(a[0].evidence).toContain("₹274 per attendee");
    expect(a[0].suggestion).toMatchObject({ owner: "Arjun Verma", due_date: "2025-04-27", campaign_id: "C02" });
  });

  it("follow edited thresholds", async () => {
    await db.query(`update rules set params = '{"cost_per_attendee_gt": 1000, "show_up_lt": 0.1}' where id = 'channel_stop'`);
    expect((await loadAlerts(db, "2025-04-20")).find((x) => x.campaign_id === "C02")).toBeUndefined();
    await db.query("select reset_data()");
  });

  it("before the event, watches cost per confirmed sign-up for Paid Social and Creators", async () => {
    const a = await loadAlerts(db, "2025-03-15");
    expect(a.every((x) => x.id.startsWith("paid-") || x.id === "pace")).toBe(true);
    for (const x of a.filter((x) => x.id.startsWith("paid-"))) expect(x.evidence).toMatch(/per confirmed sign-up/);
  });

  it("fires a bet alert from a team-entered metric", async () => {
    await db.query("update campaign_plans set metric_value = 8 where campaign_id = 'B02'");
    const a = await loadAlerts(db, "2025-04-20");
    expect(a.find((x) => x.id === "bet-B02")).toMatchObject({ severity: "act" });
    await db.query("update campaign_plans set metric_value = null where campaign_id = 'B02'");
  });
});

describe("pace series", () => {
  it("as of 1 Mar: on pace (1,145 vs 1,129 expected) and the chart stops actuals at the date", async () => {
    const p = await loadPace(db, "2025-03-01");
    expect(p.now).toMatchObject({ actual: 1145, expected: 1129, alarm: false });
    expect(p.checkpoint.date).toBe("2025-03-01");
    expect(p.series.find((s) => s.week_end > "2025-03-07")?.actual).toBeNull();
    // As of 1 Mar the revised plan does not exist yet: the whole line uses the launch goal.
    expect(new Set(p.series.map((s) => s.goal))).toEqual(new Set([2800]));
  });

  it("as of 20 Apr the goal switches to the revised plan from 15 Mar", async () => {
    const p = await loadPace(db, "2025-04-20");
    expect(p.series.find((s) => s.week_end < "2025-03-15")!.goal).toBe(2800);
    expect(p.series.at(-1)!.goal).toBe(3200);
  });
});
