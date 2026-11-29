// "What needs attention": alerts triggered only by rows of the rules table, each with the metric values
// that triggered it and a suggested task the user can edit and save.
//
// Before the event, nobody has attended, so channel calls have no data; the paid-rebuild rule
// (cost per confirmed sign-up, a leading indicator) watches Paid Social and Creators instead.
// From the event onwards, the channel "Our call" rules (cost per attendee, show-up) govern.
import type { ChannelStats } from "./metrics";
import { day, inr, pct } from "./format";
import { betCall, channelCall, type Rule } from "./rules";

export type Severity = "act" | "fix" | "watch";
export type Alert = {
  id: string; severity: Severity; campaign_id: string | null; title: string; evidence: string; rule: string;
  suggestion: { title: string; owner: string | null; due_date: string; campaign_id: string | null; reason: string };
};

export type BetPlan = { campaign_id: string; name: string; owner_name: string | null; metric_value: number | null };
export type PaceResult = { actual: number; expected: number; ratio: number | null; alarm: boolean; alarm_ratio: number; goal: number } | null;

const PAID_REBUILD = ["C02", "C03"];
const RANK: Record<Severity, number> = { act: 0, fix: 1, watch: 2 };

export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function buildAlerts(a: {
  asOf: string; eventHeld: boolean; channels: ChannelStats[]; channelsWeekAgo: ChannelStats[];
  rules: Rule[]; pace: PaceResult; bets: BetPlan[];
}): Alert[] {
  const due = addDays(a.asOf, 7);
  const out: Alert[] = [];

  if (a.eventHeld) {
    for (const c of a.channels) {
      const v = channelCall(c, a.rules);
      if (v.call !== "Stop" && v.call !== "Change") continue;
      out.push({
        id: `channel-${c.campaign_id}`, severity: v.call === "Stop" ? "act" : "fix", campaign_id: c.campaign_id,
        title: `${c.campaign_name}: ${v.call === "Stop" ? "stop or rebuild" : "change the approach"}`,
        evidence: `${inr(c.cost_per_attendee)} per attendee, ${pct(c.show_up)} show-up (${c.attended} of ${c.confirmed} confirmed came).`,
        rule: v.reason.split("Rule: ")[1] ?? v.reason,
        suggestion: {
          title: `${v.call === "Stop" ? "Decide whether to stop" : "Rework"} ${c.campaign_name} for 2026`,
          owner: c.owner_name, due_date: due, campaign_id: c.campaign_id,
          reason: `${v.call} rule triggered: ${inr(c.cost_per_attendee)} per attendee and ${pct(c.show_up)} show-up as of ${day(a.asOf)}.`,
        },
      });
    }
  } else {
    const rule = a.rules.find((r) => r.id === "bet_paid");
    const p = rule?.params as { scale: number; stop_above: number } | undefined;
    for (const c of a.channels.filter((c) => PAID_REBUILD.includes(c.campaign_id))) {
      if (!rule || !p || c.cost_per_confirmed == null) continue;
      const prev = a.channelsWeekAgo.find((x) => x.campaign_id === c.campaign_id)?.cost_per_confirmed ?? null;
      const twoWeeks = c.cost_per_confirmed > p.stop_above && prev != null && prev > p.stop_above;
      if (c.cost_per_confirmed < p.scale) continue;
      out.push({
        id: `paid-${c.campaign_id}`, severity: twoWeeks ? "act" : "fix", campaign_id: c.campaign_id,
        title: `${c.campaign_name}: ${twoWeeks ? `over ${inr(p.stop_above)} per confirmed sign-up for 2 weeks` : "cost per confirmed sign-up above target"}`,
        evidence: `${inr(c.cost_per_confirmed)} per confirmed sign-up now${prev != null ? `, ${inr(prev)} a week earlier` : ""} (${c.confirmed} confirmed for ${inr(c.spend)}).`,
        rule: rule.description ?? rule.name,
        suggestion: {
          title: `Cut ${c.campaign_name} cost per confirmed sign-up below ${inr(p.scale)}`,
          owner: c.owner_name, due_date: due, campaign_id: c.campaign_id,
          reason: `Paid rebuild rule: ${inr(c.cost_per_confirmed)} per confirmed sign-up as of ${day(a.asOf)}.`,
        },
      });
    }
  }

  if (a.pace?.alarm && a.pace.ratio != null) {
    out.push({
      id: "pace", severity: "act", campaign_id: null,
      title: "Registrations are behind pace",
      evidence: `${a.pace.actual} registered vs ${a.pace.expected} expected by now on the 2025 curve (${pct(a.pace.ratio)} of pace, goal ${a.pace.goal}).`,
      rule: `Alarm below ${pct(a.pace.alarm_ratio)} of pace.`,
      suggestion: {
        title: "Recover registration pace", owner: null, due_date: addDays(a.asOf, 3), campaign_id: null,
        reason: `${pct(a.pace.ratio)} of pace as of ${day(a.asOf)}.`,
      },
    });
  }

  for (const b of a.bets) {
    const rule = a.rules.find((r) => r.scope === "bet" && r.applies_to === b.campaign_id);
    if (!rule) continue;
    const v = betCall(b.metric_value, rule);
    if (v.call !== "Stop" && v.call !== "Change") continue;
    out.push({
      id: `bet-${b.campaign_id}`, severity: v.call === "Stop" ? "act" : "fix", campaign_id: b.campaign_id,
      title: `${b.name}: ${v.call.toLowerCase()}`,
      evidence: `${rule.metric} = ${b.metric_value} (entered by the team).`,
      rule: rule.description ?? rule.name,
      suggestion: {
        title: `${v.call === "Stop" ? "Stop or rescope" : "Adjust"} ${b.name}`, owner: b.owner_name, due_date: due,
        campaign_id: b.campaign_id, reason: `${rule.name} rule: ${rule.metric} = ${b.metric_value}.`,
      },
    });
  }

  return out.sort((x, y) => RANK[x.severity] - RANK[y.severity]);
}

// ---- Loader shared by Overview and the copilot's list_alerts ----
import type { Db } from "./db";
import { metrics } from "./metrics";
import { loadPace } from "./pace";

// Pass channels/pace when the caller already has them, to avoid recomputing.
export async function loadAlerts(db: Db, asOf: string, have: { channels?: ChannelStats[]; pace?: PaceResult } = {}) {
  const m = metrics(db);
  const eventHeld = asOf >= "2025-04-12";
  const weekAgo = addDays(asOf, -7) < "2025-01-15" ? "2025-01-15" : addDays(asOf, -7);
  const [channels, channelsWeekAgo, rules, bets, pace] = await Promise.all([
    have.channels ?? m.channels(asOf),
    eventHeld ? [] : m.channels(weekAgo),   // only the pre-event paid rule needs last week
    db.query<Rule>("select * from rules order by sort"),
    db.query<BetPlan>("select campaign_id, name, owner_name, metric_value::float8 metric_value from campaign_plans where kind = 'bet'"),
    have.pace !== undefined ? have.pace : loadPace(db, asOf).then((p) => p.now),
  ]);
  return buildAlerts({ asOf, eventHeld, channels, channelsWeekAgo, rules, pace, bets });
}
