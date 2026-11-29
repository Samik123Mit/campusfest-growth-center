import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../lib/db";
import { addCheckin, getSpendDay, setSpend, setStatus, sourceCounts, updateRule } from "../lib/data-edits";
import { metrics } from "../lib/metrics";
import { planStore, validatePlan } from "../lib/plans";
import { one, seededDb } from "./db";

let db: Db;
beforeAll(async () => { db = await seededDb(); }, 120_000);
const END = "2025-04-20";

describe("record edits flow into every metric, and reset undoes them", () => {
  it("spend: one Paid Social day changes the channel and total", async () => {
    const day = await one<{ activity_date: string }>(db, "select to_char(activity_date, 'YYYY-MM-DD') activity_date from v_daily_marketing where campaign_id = 'C02' and marketing_spend_inr > 0 limit 1");
    const row = (await getSpendDay(db, "C02", day.activity_date))!;
    await setSpend(db, { activity_id: row.activity_id, marketing_spend_inr: row.marketing_spend_inr + 10000 });
    const m = metrics(db);
    expect((await m.overview(END)).spend).toBe(284000);
    expect((await m.channels(END)).find((c) => c.campaign_id === "C02")!.spend).toBe(103000);
    expect((await sourceCounts(db)).find((c) => c.table_name === "daily_marketing")!.edited).toBeGreaterThan(0);
  });

  it("check-in: a verified external walk-in adds one attendee; a denied one adds none", async () => {
    const m = metrics(db);
    const [p] = await db.query<{ person_id: string }>(
      "select person_id from people where person_type = 'external' and person_id not in (select person_id from m_attendees('2025-04-20')) limit 1");
    await addCheckin(db, { person_id: p.person_id, occurred_at: "2025-04-13T12:00", result: "denied", verification: "verified" });
    expect((await m.overview(END)).attendees).toBe(2050);
    await addCheckin(db, { person_id: p.person_id, occurred_at: "2025-04-13T12:05" });
    const o = await m.overview(END);
    expect([o.attendees, o.walk_ins]).toEqual([2051, 126]);
    // The check-in is on day 2, so a 12 Apr snapshot does not see it.
    expect((await m.overview("2025-04-12")).attendees).toBe(1430);
  });

  it("status: a new version wins from its effective time only", async () => {
    const [r] = await db.query<{ registration_id: string }>(
      "select registration_id from m_latest_status('2025-04-20') where status = 'confirmed' and campaign_id = 'C02' limit 1");
    await setStatus(db, { registration_id: r.registration_id, status: "cancelled", effective_at: "2025-04-05T10:00" });
    const m = metrics(db);
    expect((await m.overview(END)).confirmed).toBe(2539);
    const before = await db.query("select * from m_latest_status('2025-04-04') where registration_id = $1", [r.registration_id]);
    expect((before[0] as { status: string }).status).not.toBe("cancelled");
  });

  it("rejects bad edits", async () => {
    await expect(setSpend(db, { activity_id: "nope", marketing_spend_inr: 5 })).rejects.toThrow(/No marketing day/);
    await expect(setSpend(db, { activity_id: "AD-C06-0120", marketing_spend_inr: 1.5 })).rejects.toThrow(/whole number/);
    await expect(addCheckin(db, { person_id: "E0001", registration_id: "R0002", occurred_at: "2025-04-12T10:00" })).rejects.toThrow(/does not belong/);
    await expect(setStatus(db, { registration_id: "R0001", status: "vip", effective_at: "2025-04-01T10:00" })).rejects.toThrow(/status/);
    await expect(updateRule(db, "channel_stop", { evil: 1 })).rejects.toThrow(/Unknown setting/);
    await expect(updateRule(db, "channel_stop", { show_up_lt: "abc" })).rejects.toThrow(/number/);
  });

  it("reset restores every validation number", async () => {
    await db.query("select reset_data()");
    const o = await metrics(db).overview(END);
    expect([o.spend, o.attendees, o.confirmed]).toEqual([274000, 2050, 2540]);
    expect((await sourceCounts(db)).every((c) => c.edited === 0)).toBe(true);
  });
});

describe("campaign plans", () => {
  it("adds a bet with the next B-id and validates edits", async () => {
    const s = planStore(db);
    const b = await s.create(validatePlan({ name: "Hostel ambassadors" }, false));
    expect(b.campaign_id).toBe("B06");
    expect((await s.update("C02", validatePlan({ budget_2026_inr: 10000 }, true))).budget_2026_inr).toBe(10000);
    expect(() => validatePlan({ budget_2026_inr: -1 }, true)).toThrow(/budget/);
    expect(() => validatePlan({ planned_start: "2026-03-01", planned_end: "2026-02-01" }, true)).toThrow(/end date/);
  });
});
