// Planning model, "Our call" rules and north-star pace, all fed from the seeded database.
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../lib/db";
import { metrics, type ChannelStats } from "../lib/metrics";
import { BASE, PLAN_2026, STRETCH, applyChanges, compare, simulate, type Baseline } from "../lib/model";
import { betCall, channelCall, type Rule } from "../lib/rules";
import { checkpointDate, curveFrom, pace, shareAt } from "../lib/pace";
import { projectAttendance } from "../lib/projection";
import { seededDb } from "./db";

let db: Db;
let stats: ChannelStats[];
let baseline: Baseline[];
let rules: Rule[];
beforeAll(async () => {
  db = await seededDb();
  stats = await metrics(db).channels("2025-04-20");
  baseline = stats;
  rules = await db.query<Rule>("select * from rules order by sort");
}, 120_000);

describe("planning model", () => {
  it("Base: 2,673 attendees at ₹112 each", () => {
    const p = simulate(baseline, { budgets: PLAN_2026, ...BASE });
    expect(p.total_spend).toBe(300000);
    expect(p.total_attendees).toBe(2673);
    expect(Math.round(p.cost_per_attendee!)).toBe(112);
    expect(p.cost_only).toEqual({ B01: 10000 });
  });

  it("Stretch: 4,073 attendees at ₹74 each", () => {
    const p = simulate(baseline, { budgets: PLAN_2026, ...STRETCH });
    expect(p.extras_total).toBe(1000);
    expect(p.total_attendees).toBe(4073);
    expect(Math.round(p.cost_per_attendee!)).toBe(74);
  });

  it("what-if: ₹30k from Paid Social to Referrals on top of Base = +164 / −126 = +38 net", () => {
    const base = simulate(baseline, { budgets: PLAN_2026, ...BASE });
    const moved = applyChanges(PLAN_2026, [{ campaign_id: "C02", delta: -30000 }, { campaign_id: "C05", delta: 30000 }]);
    expect([moved.C02, moved.C05]).toEqual([10000, 85000]);
    const c = compare(base, simulate(baseline, { budgets: moved, ...BASE }));
    const d = Object.fromEntries(c.channels.map((x) => [x.campaign_id, x.delta]));
    expect(d).toEqual({ C05: 164, C02: -126 });
    expect(c.net).toBe(38);
    expect(c.spend_after).toBe(c.spend_before);
  });

  it("2025 spend reproduces 2025 attendance when lift = 0 and elasticity has no effect", () => {
    const budgets = Object.fromEntries(baseline.map((b) => [b.campaign_id, b.spend]));
    const p = simulate(baseline, { budgets, elasticity: 0.6, lift: 0, walkIns: 125 });
    // Only difference from 2,050 is show-up rounded to whole %.
    expect(Math.abs(p.total_attendees - 2050)).toBeLessThanOrEqual(5);
  });

  it("caps show-up at 95% and returns its assumptions", () => {
    const p = simulate(baseline, { budgets: PLAN_2026, elasticity: 0.6, lift: 0.3, walkIns: 0 });
    expect(Math.max(...p.channels.map((c) => c.show_up_new))).toBe(0.95);
    expect(p.assumptions.join(" ")).toMatch(/Elasticity 0.6/);
  });

  it("rejects nonsense inputs", () => {
    expect(() => simulate(baseline, { budgets: { C01: -1 }, ...BASE })).toThrow(/≥ 0/);
    expect(() => simulate(baseline, { budgets: PLAN_2026, ...BASE, elasticity: 9 })).toThrow(/elasticity/);
    expect(() => applyChanges(PLAN_2026, [{ campaign_id: "C02", delta: -50000 }])).toThrow(/≥ 0/);
  });
});

describe("Our call", () => {
  it("Referrals and College scale up, Paid Social stops, Creators change, the rest keep", () => {
    const calls = Object.fromEntries(stats.map((s) => [s.campaign_name, channelCall(s, rules).call]));
    expect(calls).toEqual({
      "Student Referrals": "Scale up", "College Partnerships": "Scale up",
      "Paid Social": "Stop", "Creator Partners": "Change",
      "Campus Ambassadors": "Keep", "Organic Search": "Keep", "Community Groups": "Keep",
    });
  });

  it("follows edited thresholds", () => {
    const edited = rules.map((r) => r.id === "channel_scale" ? { ...r, params: { cost_per_attendee_lt: 75, show_up_gte: 0.85 } } : r);
    const college = stats.find((s) => s.campaign_id === "C04")!;
    expect(channelCall(college, edited).call).toBe("Keep");
  });

  it("says No data before anyone has attended", () => {
    expect(channelCall({ channel: "paid_social", cost_per_attendee: null, show_up: 0 }, rules).call).toBe("No data");
  });
});

describe("bet rules", () => {
  const rule = (id: string) => rules.find((r) => r.id === id)!;
  it.each([
    ["bet_showup", 0.65, "Scale up"], ["bet_showup", 0.5, "Change"], ["bet_showup", 0.3, "Change"],
    ["bet_chapters", 15, "Scale up"], ["bet_chapters", 12, "Change"], ["bet_chapters", 9, "Stop"],
    ["bet_referral", 0.25, "Scale up"], ["bet_referral", 0.1, "Change"], ["bet_referral", 0.05, "Stop"],
    ["bet_paid", 90, "Scale up"], ["bet_paid", 150, "Change"], ["bet_paid", 160, "Stop"],
    ["bet_shuttles", 0.6, "Scale up"], ["bet_shuttles", 0.45, "Change"], ["bet_shuttles", 0.2, "Stop"],
  ] as const)("%s at %s → %s", (id, v, call) => {
    expect(betCall(v, rule(id)).call).toBe(call);
  });

  it("no value entered → No data", () => {
    expect(betCall(null, rule("bet_chapters")).call).toBe("No data");
  });
});

describe("projected final attendance", () => {
  it("lands on the actual 2,050 when run on the final data, and stays close a month earlier", async () => {
    const m = metrics(db);
    const curve = curveFrom(await m.trend("2025-04-20", "registrations", "day"));
    expect(projectAttendance(stats, stats, curve, "2025-04-20")!.projected).toBe(2050);
    const early = projectAttendance(await m.channels("2025-03-15"), stats, curve, "2025-03-15")!;
    expect(Math.abs(early.projected - 2050)).toBeLessThan(300);
    expect(early.assumptions.join(" ")).toMatch(/benchmark/);
  });

  it("has nothing to project before any registrations", async () => {
    const m = metrics(db);
    const curve = curveFrom(await m.trend("2025-04-20", "registrations", "day"));
    expect(projectAttendance(await m.channels("2025-01-15"), stats, curve, "2025-01-15")).toBeNull();
  });
});

describe("north-star pace", () => {
  it("6 weeks before the event (1 Mar 2025) the 2025 curve had 40.3% of registrations", async () => {
    const daily = await metrics(db).trend("2025-04-20", "registrations", "day");
    const curve = curveFrom(daily);
    const cp = checkpointDate("2025-04-12", 6);
    expect(cp).toBe("2025-03-01");
    expect(Math.round(shareAt(curve, cp) * 1000) / 10).toBe(40.3);
    expect(shareAt(curve, "2025-04-20")).toBe(1);
  });

  it("alarms below 85% of pace", async () => {
    const curve = curveFrom(await metrics(db).trend("2025-04-20", "registrations", "day"));
    const params = { alarm_ratio: 0.85, checkpoint_weeks_before_event: 6 };
    // 1,145 registered by 1 Mar vs a 2,800 goal × 40.3% = 1,129 expected → on pace.
    const ok = pace(curve, "2025-03-01", 1145, 2800, params)!;
    expect(ok.expected).toBe(1129);
    expect(ok.alarm).toBe(false);
    expect(pace(curve, "2025-03-01", 900, 2800, params)!.alarm).toBe(true);
    expect(pace(curve, "2025-03-01", 1145, null, params)).toBeNull();
  });
});
