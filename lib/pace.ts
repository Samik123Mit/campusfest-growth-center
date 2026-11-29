// North-star pace: cumulative registrations vs the registration goal, shaped by the 2025 curve.
// expected(date) = goal × share of final 2025 registrations reached by that date.
// The slides' "week 6 checkpoint" is read as 6 weeks before the event (1 Mar 2025); the data puts
// that share at 40.3% (the slides say 41%). The checkpoint share is computed, never typed in.
import type { TrendPoint } from "./metrics";

export type PaceParams = { alarm_ratio: number; checkpoint_weeks_before_event: number };

export type Curve = { date: string; share: number }[];

export function curveFrom(dailyRegistrations: TrendPoint[]): Curve {
  const final = dailyRegistrations.at(-1)?.cumulative ?? 0;
  return dailyRegistrations.map((p) => ({ date: p.period_end, share: final ? p.cumulative / final : 0 }));
}

export function shareAt(curve: Curve, date: string) {
  let s = 0;
  for (const p of curve) { if (p.date <= date) s = p.share; else break; }
  return s;
}

export function checkpointDate(eventStart: string, weeksBefore: number) {
  const d = new Date(eventStart + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - weeksBefore * 7);
  return d.toISOString().slice(0, 10);
}

export function pace(curve: Curve, asOf: string, actual: number, goal: number | null, p: PaceParams) {
  if (!goal) return null;
  const share = shareAt(curve, asOf);
  const expected = goal * share;
  const ratio = expected ? actual / expected : null;
  return {
    as_of: asOf, actual, goal, curve_share: share, expected: Math.round(expected),
    ratio, alarm: ratio != null && ratio < p.alarm_ratio, alarm_ratio: p.alarm_ratio,
  };
}

// ---- Loader: pace for a date plus the weekly series for the chart ----
import type { Db } from "./db";
import { HISTORY_END, metrics } from "./metrics";
import type { Rule } from "./rules";

export type PacePoint = { week: number; week_end: string; actual: number | null; expected: number; goal: number };

export async function loadPace(db: Db, asOf: string) {
  const m = metrics(db);
  const [daily, targets, rule, o] = await Promise.all([
    m.trend(HISTORY_END, "registrations", "day"),
    db.query<{ d: string; goal: number }>(
      "select to_char(effective_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') d, registration_goal goal from targets order by effective_at"),
    db.query<Rule>("select * from rules where id = 'pace'"),
    m.overview(asOf),
  ]);
  const curve = curveFrom(daily);
  const params = (rule[0]?.params ?? { alarm_ratio: 0.85, checkpoint_weeks_before_event: 6 }) as PaceParams;
  // Only targets already set by the as-of date: a later revision must not appear in an earlier snapshot.
  const goalOn = (d: string) => [...targets].reverse().find((t) => t.d <= d && t.d <= asOf)?.goal ?? null;

  // Weekly points from the first week to the event; actual stops at the as-of date.
  const series: PacePoint[] = [];
  const weekly = await m.trend(HISTORY_END, "registrations", "week");
  for (const w of weekly) {
    const goal = goalOn(w.period_end);
    if (goal == null || w.period_start > "2025-04-13") continue;
    const actualRows = daily.filter((p) => p.period_end <= w.period_end && p.period_end <= asOf);
    series.push({
      week: w.period, week_end: w.period_end,
      actual: w.period_start <= asOf ? (actualRows.at(-1)?.cumulative ?? 0) : null,
      // The week containing the as-of date is compared at the as-of date, not its week end.
      expected: Math.round(goal * shareAt(curve, w.period_start <= asOf && asOf < w.period_end ? asOf : w.period_end)), goal,
    });
  }
  const now = pace(curve, asOf, o.registrations, o.registration_goal, params);
  const cp = checkpointDate("2025-04-12", params.checkpoint_weeks_before_event);
  return { now, series, params, checkpoint: { date: cp, share: shareAt(curve, cp) } };
}
