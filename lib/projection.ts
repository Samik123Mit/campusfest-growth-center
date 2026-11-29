// Projected final attendance for a date before the event. Shown only before the event starts.
//
//   projected = Σ_channel (confirmed so far ÷ share of 2025 registrations reached by this date) × channel show-up
//             + walk-ins
//
// Two inputs are 2025 benchmarks that were NOT known on an earlier date: the registration curve and
// each channel's final show-up rate. They are returned as labelled assumptions, never hidden.
import type { ChannelStats } from "./metrics";
import { shareAt, type Curve } from "./pace";

export const WALK_INS_2025 = 125;

export function projectAttendance(now: ChannelStats[], benchmark: ChannelStats[], curve: Curve, asOf: string) {
  const share = shareAt(curve, asOf);
  if (share <= 0) return null;
  const bench = new Map(benchmark.map((b) => [b.campaign_id, b.show_up ?? 0]));
  const fromChannels = now.reduce((s, c) => s + (c.confirmed / share) * (bench.get(c.campaign_id) ?? 0), 0);
  return {
    projected: Math.round(fromChannels + WALK_INS_2025),
    share_of_registrations_so_far: share,
    assumptions: [
      `Sign-ups so far are ${Math.round(share * 100)}% of the final total, as in 2025 on the same date.`,
      "Each channel keeps its 2025 final show-up rate (a benchmark, not known on this date).",
      `${WALK_INS_2025} walk-ins, as in 2025.`,
    ],
  };
}
