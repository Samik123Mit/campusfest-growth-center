// Asserts every validation number in the brief (section 2), full period as of 20 Apr 2025,
// plus snapshot behaviour and that edits flow through.
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../lib/db";
import { metrics, type Metrics } from "../lib/metrics";
import { one, seededDb } from "./db";

let db: Db;
let m: Metrics;
beforeAll(async () => { db = await seededDb(); m = metrics(db); }, 120_000);

const END = "2025-04-20";
const n = async (sql: string) => Number((await one<{ n: number }>(db, sql)).n);

describe("check-in cleaning chain", () => {
  it("3,390 → 3,370 → 3,290 → 3,250 → 2,050 unique, 1,925 attributed + 125 walk-ins", async () => {
    expect(await n("select count(*) n from checkins")).toBe(3390);
    expect(await n("select count(*) n from v_checkins")).toBe(3370);
    expect(await n("select count(*) n from v_checkins where result = 'admitted' and verification = 'verified'")).toBe(3290);
    expect(await n(`select count(*) n from v_checkins c join people p using (person_id)
      where result = 'admitted' and verification = 'verified' and person_type = 'external'`)).toBe(3250);
    const o = await m.overview(END);
    expect([o.attendees, o.attributed, o.walk_ins]).toEqual([2050, 1925, 125]);
  });

  it("day 1 1,430, day 2 1,345, both 725, day 2 only 620", async () => {
    const d = await m.dayOverlap(END);
    expect(d).toMatchObject({ day1: "2025-04-12", day2: "2025-04-13", day1_people: 1430, day2_people: 1345, both_days: 725, day2_only: 620, either_day: 2050 });
  });
});

describe("registrations and spend", () => {
  it("2,840 registrations; latest status confirmed 2,540 / cancelled 183 / waitlisted 88 / interested 29", async () => {
    const o = await m.overview(END);
    expect(o.registrations).toBe(2840);
    const s = Object.fromEntries((await m.statusCounts(END)).map((r) => [r.status, r.n]));
    expect(s).toEqual({ confirmed: 2540, cancelled: 183, waitlisted: 88, interested: 29 });
  });

  it("total spend after dedupe is ₹2,74,000", async () => {
    expect((await m.overview(END)).spend).toBe(274000);
  });
});

describe("per channel", () => {
  const expected = {
    "Student Referrals":    { spend: 19000, registrations: 350, confirmed: 320, attended: 275, show: 86, cpa: 69 },
    "College Partnerships": { spend: 31000, registrations: 450, confirmed: 420, attended: 385, show: 92, cpa: 81 },
    "Community Groups":     { spend: 16000, registrations: 200, confirmed: 185, attended: 165, show: 89, cpa: 97 },
    "Campus Ambassadors":   { spend: 42000, registrations: 520, confirmed: 480, attended: 390, show: 81, cpa: 108 },
    "Organic Search":       { spend: 14000, registrations: 290, confirmed: 265, attended: 195, show: 74, cpa: 72 },
    "Paid Social":          { spend: 93000, registrations: 680, confirmed: 580, attended: 340, show: 59, cpa: 274 },
    "Creator Partners":     { spend: 59000, registrations: 350, confirmed: 290, attended: 175, show: 60, cpa: 337 },
  };

  it("matches the brief's channel table", async () => {
    const rows = await m.channels(END);
    expect(rows).toHaveLength(7);
    for (const r of rows) {
      const e = expected[r.campaign_name as keyof typeof expected];
      expect(e, r.campaign_name).toBeDefined();
      expect({
        spend: r.spend, registrations: r.registrations, confirmed: r.confirmed, attended: r.attended,
        show: Math.round(r.show_up! * 100), cpa: Math.round(r.cost_per_attendee!),
      }, r.campaign_name).toEqual(e);
    }
  });

  it("Paid Social cost per confirmed sign-up = ₹160", async () => {
    const paid = (await m.channels(END)).find((r) => r.campaign_name === "Paid Social")!;
    expect(Math.round(paid.cost_per_confirmed!)).toBe(160);
  });
});

describe("engagement (registered people; correlation only)", () => {
  const pct = (rows: Awaited<ReturnType<Metrics["engagementLift"]>>, c: string) =>
    Math.round(rows.find((r) => r.cohort === c)!.rate! * 100);

  it("brochure downloaders attended 75% vs 60%", async () => {
    const r = await m.engagementLift(END, "brochure_download");
    expect([pct(r, "with"), pct(r, "without")]).toEqual([75, 60]);
  });

  it("nurture email clickers attended 69% vs 68%", async () => {
    const r = await m.engagementLift(END, "nurture_email_clicked");
    expect([pct(r, "with"), pct(r, "without")]).toEqual([69, 68]);
  });
});

describe("funnel", () => {
  it("runs saw → visited → known → registered → confirmed → came with conversions", async () => {
    const f = await m.funnel(END);
    expect(f.map((s) => s.step)).toEqual(["saw", "visited", "known person", "registered", "confirmed", "came"]);
    expect(f.slice(3).map((s) => s.value)).toEqual([2840, 2540, 1925]);
    expect(f[0].conversion).toBeNull();
    expect(f[5].conversion).toBeCloseTo(1925 / 2540);
  });

  it("filters by campaign", async () => {
    const f = await m.funnel(END, "C02");
    expect(f.slice(3).map((s) => s.value)).toEqual([680, 580, 340]);
  });
});

describe("snapshots never leak later outcomes", () => {
  it("as of 1 Mar 2025: no check-ins, launch plan in force", async () => {
    const o = await m.overview("2025-03-01");
    expect(o.attendees).toBe(0);
    expect(o.target_version).toBe("Attendee launch plan");
    expect([o.visitors_goal, o.registration_goal, o.budget]).toEqual([1800, 2800, 240000]);
    expect(o.registrations).toBeLessThan(2840);
    expect(o.spend).toBeLessThan(274000);
  });

  it("as of 15 Mar 2025 the revised plan applies", async () => {
    expect((await m.targets("2025-03-15"))?.target_version).toBe("Attendee revised plan");
    expect((await m.targets("2025-03-14"))?.target_version).toBe("Attendee launch plan");
  });

  it("before the first plan there is no target", async () => {
    expect(await m.targets("2025-01-14")).toBeNull();
  });

  it("as of 11 Apr nobody has attended; as of 12 Apr only day-1 people", async () => {
    expect((await m.overview("2025-04-11")).attendees).toBe(0);
    const d = await m.dayOverlap("2025-04-12");
    expect([d.day1_people, d.day2_people, d.either_day]).toEqual([1430, 0, 1430]);
  });

  it("status uses the version in force on the date, not the final one", async () => {
    const early = await m.statusCounts("2025-03-01");
    const total = early.reduce((s, r) => s + r.n, 0);
    expect(total).toBe((await m.overview("2025-03-01")).registrations);
  });
});

describe("trend", () => {
  it("weekly spend sums to total spend; confirmed is a stock ending at 2,540", async () => {
    const spend = await m.trend(END, "spend", "week");
    expect(spend[0].period_start).toBe("2025-01-15");
    expect(spend.at(-1)!.cumulative).toBe(274000);
    const conf = await m.trend(END, "confirmed", "week");
    expect(conf.at(-1)!.value).toBe(2540);
  });

  it("rejects unknown metrics and bad dates", async () => {
    // @ts-expect-error invalid metric on purpose
    await expect(m.trend(END, "revenue")).rejects.toThrow(/Unknown metric/);
    await expect(m.overview("20 April")).rejects.toThrow(/as_of/);
  });
});

describe("edits flow through", () => {
  it("changing one Paid Social day's spend changes the channel total", async () => {
    const before = (await m.channels(END)).find((r) => r.campaign_id === "C02")!.spend;
    const row = await one<{ activity_id: string; marketing_spend_inr: number }>(db,
      "select activity_id, marketing_spend_inr from v_daily_marketing where campaign_id = 'C02' and marketing_spend_inr > 0 limit 1");
    await db.query("update daily_marketing set marketing_spend_inr = marketing_spend_inr + 5000 where activity_id = $1", [row.activity_id]);
    expect((await m.channels(END)).find((r) => r.campaign_id === "C02")!.spend).toBe(before + 5000);
    await db.query("select reset_data()");
    expect((await m.overview(END)).spend).toBe(274000);
  });
});
