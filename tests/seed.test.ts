import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../lib/db";
import { migrate } from "../lib/db";
import { one, seededDb } from "./db";

let db: Db;
beforeAll(async () => { db = await seededDb(); }, 120_000);

const count = async (sql: string) => Number((await one<{ n: number }>(db, sql)).n);

describe("seed", () => {
  it("loads every sheet row, duplicates included", async () => {
    const expected: Record<string, number> = {
      event: 1, targets: 2, campaigns: 7, daily_marketing: 483, people: 3685,
      interactions: 11650, registrations: 2840, registration_history: 5911, checkins: 3390,
    };
    for (const [t, n] of Object.entries(expected)) {
      expect(await count(`select count(*) n from ${t}`), t).toBe(n);
    }
  });

  it("keeps import-retry duplicates in raw tables", async () => {
    expect(await count("select count(distinct event_id) n from checkins")).toBe(3370);
    expect(await count("select count(distinct activity_id) n from daily_marketing")).toBe(481);
    expect(await count("select count(distinct history_id) n from registration_history")).toBe(5907);
  });

  it("reads naive datetimes as Asia/Kolkata", async () => {
    const r = await one<{ t: string }>(db,
      "select to_char(event_starts_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') t from event");
    expect(r.t).toBe("2025-04-12 10:00");
  });

  it("seeds rules, 2026 plan and preset scenarios", async () => {
    expect(await count("select count(*) n from rules")).toBe(9);
    expect(await count("select sum(budget_2026_inr) n from campaign_plans")).toBe(300000);
    expect(await count("select count(*) n from scenarios where preset")).toBe(2);
  });

  it("reset_data restores the original data", async () => {
    await db.exec("update daily_marketing set marketing_spend_inr = 999999 where activity_id = 'AD-C06-0120'");
    await db.exec("delete from checkins");
    await db.exec("update rules set params = '{}' where id = 'pace'");
    await db.query("select reset_data()");
    expect(await count("select count(*) n from checkins")).toBe(3390);
    expect(await count("select sum(marketing_spend_inr) n from daily_marketing where activity_id = 'AD-C06-0120'")).toBe(1400);
    expect(await count("select (params->>'alarm_ratio')::numeric * 100 n from rules where id = 'pace'")).toBe(85);
  });

  it("migrations are re-runnable without touching data", async () => {
    await migrate(db);
    expect(await count("select count(*) n from checkins")).toBe(3390);
  });
});
