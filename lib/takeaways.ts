// One-sentence takeaways, built only from metric results. No sentence here contains a number
// that did not come from its arguments.
import type { Takeaway } from "@/components/PageHeader";
import type { ChannelStats, Overview } from "./metrics";
import { day, inr, int, pct } from "./format";

export function overviewTakeaway(o: Overview, channels: ChannelStats[]): Takeaway {
  const basedOn = `get_overview and compare_campaigns as of ${day(o.as_of)}`;
  if (!o.target_version) {
    return { text: `No target was in force on ${day(o.as_of)}; the launch plan starts on 15 Jan 2025.`, basedOn };
  }
  if (o.attendees === 0) {
    const goal = o.registration_goal ?? 0;
    return {
      text: `Nobody has attended yet: ${int(o.registrations)} registrations so far, ${pct(goal ? o.registrations / goal : null)} of the ${int(goal)} goal in the ${o.target_version.toLowerCase()}.`,
      basedOn,
    };
  }
  const ranked = channels.filter((c) => c.show_up != null).sort((a, b) => a.show_up! - b.show_up!);
  const gap = o.visitors_goal != null ? o.visitors_goal - o.attendees : null;
  const lead = gap != null && gap > 0
    ? `${int(o.attendees)} people came, ${int(gap)} short of the ${int(o.visitors_goal)} goal`
    : `${int(o.attendees)} people came, meeting the ${int(o.visitors_goal)} goal`;
  if (ranked.length < 3) return { text: `${lead}.`, basedOn };
  const [w1, w2] = ranked;
  const rest = ranked.slice(2);
  return {
    text: `${lead}. ${w1.campaign_name} and ${w2.campaign_name} showed up at ${pct(w1.show_up)} and ${pct(w2.show_up)}, against ${pct(rest[0].show_up)}–${pct(rest.at(-1)!.show_up)} for the other channels.`,
    basedOn,
  };
}

export function campaignsTakeaway(rows: (ChannelStats & { verdict: { call: string } })[], asOf: string): Takeaway {
  const basedOn = `compare_campaigns as of ${day(asOf)}`;
  const byCost = rows.filter((r) => r.cost_per_attendee != null).sort((a, b) => a.cost_per_attendee! - b.cost_per_attendee!);
  if (byCost.length < 2) {
    const byCpc = rows.filter((r) => r.cost_per_confirmed != null).sort((a, b) => a.cost_per_confirmed! - b.cost_per_confirmed!);
    if (byCpc.length < 2) return { text: "Too early to compare channels: no confirmed sign-ups yet.", basedOn };
    const [best, worst] = [byCpc[0], byCpc.at(-1)!];
    return {
      text: `Before the event, ${best.campaign_name} is the cheapest at ${inr(best.cost_per_confirmed)} per confirmed sign-up; ${worst.campaign_name} costs ${inr(worst.cost_per_confirmed)}.`,
      basedOn,
    };
  }
  const best = byCost[0], worst = byCost.at(-1)!;
  const stop = rows.filter((r) => r.verdict.call === "Stop" || r.verdict.call === "Change");
  const stopSpend = stop.reduce((s, r) => s + r.spend, 0);
  const total = rows.reduce((s, r) => s + r.spend, 0);
  return {
    text: `${best.campaign_name} brought people in at ${inr(best.cost_per_attendee)} each and ${worst.campaign_name} at ${inr(worst.cost_per_attendee)}; the channels marked stop or change took ${pct(total ? stopSpend / total : null)} of spend.`,
    basedOn,
  };
}
