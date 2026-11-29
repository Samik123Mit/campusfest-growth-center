// 2026 planning model from the strategy slides. Pure functions: the Planner, the copilot's
// simulate_budget tool and the Overview projection all call these.
//
//   confirmed_new = confirmed_2025 × (spend_new ÷ spend_2025) ^ elasticity        (per channel)
//   attended_new  = confirmed_new × min(show_up_2025 + lift, 0.95)
//
// Rounding: show_up_2025 is rounded to whole % (the figure shown on screen) and people are rounded
// only at totals and deltas. This reproduces the slides exactly (Base 2,673, Stretch 4,073,
// ₹30k Paid Social → Referrals = +164 / −126 = +38). Rounding each channel instead gives 4,072 / +39.

export const SHOWUP_CAP = 0.95;

export type Baseline = {
  campaign_id: string; campaign_name: string;
  spend: number; confirmed: number; attended: number;
};

export type PlanInput = {
  budgets: Record<string, number>;   // campaign_id -> INR. Ids without a 2025 baseline (e.g. B01) count as cost only.
  elasticity: number;
  lift: number;                      // show-up lift in rate points, 0.05 = +5 points
  walkIns: number;
  extras?: Record<string, number>;   // label -> net new attendees from new initiatives
};

export type ChannelProjection = {
  campaign_id: string; campaign_name: string;
  spend_2025: number; spend_new: number;
  confirmed_2025: number; confirmed_new: number;
  show_up_2025: number; show_up_new: number;
  attended_2025: number; attended_new: number;   // unrounded; display with Math.round
};

export type Projection = {
  channels: ChannelProjection[];
  channel_attendees: number;   // rounded
  walk_ins: number;
  extras: Record<string, number>;
  extras_total: number;
  total_attendees: number;     // rounded
  total_spend: number;
  cost_per_attendee: number | null;
  cost_only: Record<string, number>;  // budget lines with no 2025 baseline, not projected
  assumptions: string[];
};

export const BASE: Omit<PlanInput, "budgets"> = { elasticity: 0.6, lift: 0.05, walkIns: 150 };
export const STRETCH: Omit<PlanInput, "budgets"> = {
  elasticity: 0.75, lift: 0.1, walkIns: 250,
  extras: { "Inter-college league with Day 2 finals": 500, "Day 2 hook": 200, "Sponsor-funded shuttles": 300 },
};
export const PLAN_2026: Record<string, number> = {
  C05: 55000, C04: 75000, C01: 55000, C07: 25000, C06: 20000, C02: 40000, C03: 20000, B01: 10000,
};

function check(input: PlanInput) {
  const { elasticity, lift, walkIns, budgets } = input;
  if (!Number.isFinite(elasticity) || elasticity < 0 || elasticity > 1.5) throw new Error("elasticity must be between 0 and 1.5");
  if (!Number.isFinite(lift) || lift < -0.5 || lift > 0.5) throw new Error("lift must be between -0.5 and 0.5 (rate points)");
  if (!Number.isInteger(walkIns) || walkIns < 0) throw new Error("walkIns must be a whole number ≥ 0");
  for (const [id, v] of Object.entries(budgets)) {
    if (!Number.isFinite(v) || v < 0) throw new Error(`budget for ${id} must be ≥ 0`);
  }
}

export function simulate(baseline: Baseline[], input: PlanInput): Projection {
  check(input);
  const byId = new Map(baseline.map((b) => [b.campaign_id, b]));
  const channels: ChannelProjection[] = [];
  const cost_only: Record<string, number> = {};
  const assumptions = [
    `Elasticity ${input.elasticity}: confirmed sign-ups scale with (new spend ÷ 2025 spend)^${input.elasticity}.`,
    `Show-up lift ${fmtPts(input.lift)} on each channel's 2025 show-up rate, capped at ${SHOWUP_CAP * 100}%.`,
    `Walk-ins: ${input.walkIns} (2025 had 125).`,
    "2025 confirmed, spend and show-up per channel come from the data as of 20 Apr 2025.",
  ];

  for (const [id, spendNew] of Object.entries(input.budgets)) {
    const b = byId.get(id);
    if (!b || b.spend <= 0 || b.confirmed <= 0) { cost_only[id] = spendNew; continue; }
    const show = Math.round((b.attended / b.confirmed) * 100) / 100;
    const confirmedNew = b.confirmed * Math.pow(spendNew / b.spend, input.elasticity);
    const showNew = Math.min(show + input.lift, SHOWUP_CAP);
    channels.push({
      campaign_id: id, campaign_name: b.campaign_name,
      spend_2025: b.spend, spend_new: spendNew,
      confirmed_2025: b.confirmed, confirmed_new: confirmedNew,
      show_up_2025: show, show_up_new: showNew,
      attended_2025: b.attended, attended_new: confirmedNew * showNew,
    });
  }
  // Channels with a 2025 baseline but no budget line in the plan get ₹0.
  for (const b of baseline) {
    if (!(b.campaign_id in input.budgets)) {
      assumptions.push(`${b.campaign_name} has no budget in this plan, so it is projected at ₹0 and 0 attendees.`);
    }
  }
  if (Object.keys(cost_only).length) {
    assumptions.push(`Budget lines with no 2025 history (${Object.keys(cost_only).join(", ")}) are counted as cost; their effect is not projected.`);
  }
  const extras = input.extras ?? {};
  const extras_total = Object.values(extras).reduce((s, v) => s + v, 0);
  if (extras_total) {
    assumptions.push(`New initiatives add ${extras_total} net attendees (${Object.entries(extras).map(([k, v]) => `${k} ${v}`).join(", ")}): an assumption, not in the 2025 data.`);
  }

  const channelExact = channels.reduce((s, c) => s + c.attended_new, 0);
  const total_spend = Object.values(input.budgets).reduce((s, v) => s + v, 0);
  const total_attendees = Math.round(channelExact + input.walkIns + extras_total);
  return {
    channels, channel_attendees: Math.round(channelExact), walk_ins: input.walkIns,
    extras, extras_total, total_attendees, total_spend,
    cost_per_attendee: total_attendees ? total_spend / total_attendees : null,
    cost_only, assumptions,
  };
}

export type BudgetChange = { campaign_id: string; delta?: number; set?: number };

export function applyChanges(budgets: Record<string, number>, changes: BudgetChange[]) {
  const out = { ...budgets };
  for (const c of changes) {
    const cur = out[c.campaign_id] ?? 0;
    const next = c.set ?? cur + (c.delta ?? 0);
    if (!Number.isFinite(next) || next < 0) throw new Error(`${c.campaign_id} budget would be ${next}; it must stay ≥ 0`);
    out[c.campaign_id] = next;
  }
  return out;
}

// Per-channel and total deltas between two projections, rounded only here.
export function compare(before: Projection, after: Projection) {
  const ids = new Set([...before.channels, ...after.channels].map((c) => c.campaign_id));
  const get = (p: Projection, id: string) => p.channels.find((c) => c.campaign_id === id)?.attended_new ?? 0;
  const channels = [...ids].map((id) => ({
    campaign_id: id,
    campaign_name: (after.channels.find((c) => c.campaign_id === id) ?? before.channels.find((c) => c.campaign_id === id))!.campaign_name,
    attended_before: Math.round(get(before, id)),
    attended_after: Math.round(get(after, id)),
    delta: Math.round(get(after, id) - get(before, id)),
  })).filter((c) => c.delta !== 0);
  return {
    channels,
    total_before: before.total_attendees,
    total_after: after.total_attendees,
    net: after.total_attendees - before.total_attendees,
    spend_before: before.total_spend,
    spend_after: after.total_spend,
  };
}

const fmtPts = (x: number) => `${x >= 0 ? "+" : ""}${Math.round(x * 100)} points`;
