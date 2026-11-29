// "Our call" for 2025 channels and status for the 2026 bets, evaluated from rows of the rules table.
import type { ChannelStats } from "./metrics";

export type Call = "Scale up" | "Keep" | "Change" | "Stop" | "No data";

export type Rule = {
  id: string; scope: "channel" | "bet" | "pace"; name: string; applies_to: string | null;
  metric: string | null; params: Record<string, unknown>; description: string | null; sort: number;
};

type ChannelParams = {
  cost_per_attendee_gt?: number; cost_per_attendee_lt?: number;
  show_up_gte?: number; show_up_lt?: number; channels?: string[];
};

export type Verdict = { call: Call; rule_id: string | null; reason: string };

const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const pct = (v: number) => `${Math.round(v * 100)}%`;

// Channel rules are tried in `sort` order (Change, Stop, Scale up by default); first match wins, else Keep.
export function channelCall(s: Pick<ChannelStats, "channel" | "cost_per_attendee" | "show_up">, rules: Rule[]): Verdict {
  if (s.cost_per_attendee == null || s.show_up == null) {
    return { call: "No data", rule_id: null, reason: "No attendees or confirmed sign-ups yet." };
  }
  const cpa = s.cost_per_attendee, show = s.show_up;
  const facts = `${inr(cpa)} per attendee, ${pct(show)} show-up`;
  for (const r of rules.filter((r) => r.scope === "channel").sort((a, b) => a.sort - b.sort)) {
    const p = r.params as ChannelParams;
    const ok =
      (p.cost_per_attendee_gt == null || cpa > p.cost_per_attendee_gt) &&
      (p.cost_per_attendee_lt == null || cpa < p.cost_per_attendee_lt) &&
      (p.show_up_gte == null || show >= p.show_up_gte) &&
      (p.show_up_lt == null || show < p.show_up_lt) &&
      (p.channels == null || p.channels.includes(s.channel));
    if (ok) return { call: r.name as Call, rule_id: r.id, reason: `${facts}. Rule: ${r.description ?? r.name}` };
  }
  return { call: "Keep", rule_id: null, reason: `${facts}. No scale, change or stop rule matches.` };
}

type BetParams = {
  higher_is_better: boolean; scale: number;
  change_from?: number; stop_below?: number | null;   // higher is better
  change_to?: number; stop_above?: number | null;     // lower is better
  stop_note?: string;
};

export function betCall(value: number | null | undefined, rule: Rule): Verdict {
  const p = rule.params as unknown as BetParams;
  const note = p.stop_note ? ` Also stop if ${p.stop_note}.` : "";
  if (value == null) return { call: "No data", rule_id: rule.id, reason: `No ${rule.metric} entered yet.${note}` };
  let call: Call;
  if (p.higher_is_better) {
    if (value >= p.scale) call = "Scale up";
    else if (p.stop_below != null && value < p.stop_below) call = "Stop";
    else call = "Change";
  } else {
    if (value < p.scale) call = "Scale up";
    else if (p.stop_above != null && value > p.stop_above) call = "Stop";
    else call = "Change";
  }
  return { call, rule_id: rule.id, reason: `${rule.metric} = ${value}. Rule: ${rule.description}${note}` };
}
