// Campaign rows for the Campaigns page and the copilot: 2025 channel stats with "Our call",
// plus the 2026 bets with their rule status.
import type { Db } from "./db";
import { metrics, type ChannelStats } from "./metrics";
import { betCall, channelCall, type Rule, type Verdict } from "./rules";

export type Plan = {
  campaign_id: string; name: string; kind: "channel" | "bet"; owner_name: string | null;
  budget_2026_inr: number; planned_start: string | null; planned_end: string | null;
  status: string; metric_label: string | null; metric_value: number | null; notes: string | null;
};

export type ChannelRow = ChannelStats & { verdict: Verdict; plan: Plan | null };
export type BetRow = Plan & { verdict: Verdict };

export const PLAN_COLS = `campaign_id, name, kind, owner_name, budget_2026_inr, to_char(planned_start, 'YYYY-MM-DD') planned_start,
  to_char(planned_end, 'YYYY-MM-DD') planned_end, status, metric_label, metric_value::float8 metric_value, notes`;

export async function loadCampaigns(db: Db, asOf: string) {
  const [channels, rules, plans] = await Promise.all([
    metrics(db).channels(asOf),
    db.query<Rule>("select * from rules order by sort"),
    db.query<Plan>(`select ${PLAN_COLS} from campaign_plans order by kind desc, campaign_id`),
  ]);
  const planOf = new Map(plans.map((p) => [p.campaign_id, p]));
  const rows: ChannelRow[] = channels.map((c) => ({ ...c, verdict: channelCall(c, rules), plan: planOf.get(c.campaign_id) ?? null }));
  const bets: BetRow[] = plans.filter((p) => p.kind === "bet").map((p) => {
    const rule = rules.find((r) => r.scope === "bet" && r.applies_to === p.campaign_id);
    return { ...p, verdict: rule ? betCall(p.metric_value, rule) : { call: "No data", rule_id: null, reason: "No decision rule for this bet." } };
  });
  return { rows, bets, rules, plans };
}
