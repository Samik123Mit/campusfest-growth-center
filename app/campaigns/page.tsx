import { WithCopilot } from "@/components/WithCopilot";
import { Call } from "@/components/Call";
import { CampaignTable } from "@/components/CampaignTable";
import { CostBars, DropOffGrid } from "@/components/CompareCharts";
import { PageHeader, Section } from "@/components/PageHeader";
import { resolveAsOf } from "@/lib/as-of";
import { loadCampaigns } from "@/lib/campaigns";
import { getDb } from "@/lib/db";
import { day, inr } from "@/lib/format";
import { HISTORY_END } from "@/lib/metrics";
import { campaignsTakeaway } from "@/lib/takeaways";

export default async function CampaignsPage({ searchParams }: PageProps<"/campaigns">) {
  const asOf = resolveAsOf((await searchParams).asOf);
  const qs = asOf === HISTORY_END ? "" : `?asOf=${asOf}`;
  const { rows, bets, rules } = await loadCampaigns(await getDb(), asOf);
  const eventHeld = asOf >= "2025-04-12";
  const p = (id: string) => (rules.find((r) => r.id === id)?.params ?? {}) as Record<string, number>;

  return (
    <WithCopilot>
      <PageHeader question="Which channels should we scale, change or stop?" takeaway={campaignsTakeaway(rows, asOf)} />

      <Section title="All channels" shows={`2025 results per channel up to ${day(asOf)}. Click a channel for its trend and bottleneck. Hover “Our call” for the rule behind it.`}>
        <CampaignTable rows={rows} qs={qs} />
      </Section>

      <div>
        <Section title="Cost per person by channel" shows="What each channel paid for one person who came, against the scale and stop thresholds.">
          <CostBars rows={rows} scaleBelow={p("channel_scale").cost_per_attendee_lt ?? 90} stopAbove={p("channel_stop").cost_per_attendee_gt ?? 250} />
        </Section>
        <Section title="Where each channel loses people" shows="Share of people who moved on at each step, side by side. Red marks each channel's weakest step.">
          <DropOffGrid rows={rows} eventHeld={eventHeld} />
        </Section>
      </div>

      <Section title="2026 bets" shows="New initiatives from the strategy, judged by their own decision rules once the team enters a value.">
        <ul className="divide-y divide-line-2 border-y border-line">
          {bets.map((b) => (
            <li key={b.campaign_id} className="grid gap-2 py-3.5 sm:grid-cols-[1fr_12rem_8rem_8rem] sm:items-center">
              <div>
                <p className="font-medium text-ink">{b.name}</p>
                <p className="text-xs text-ink-3">{b.notes}</p>
              </div>
              <p className="text-sm text-ink-2">{b.metric_label}: <span className="num text-ink">{b.metric_value ?? "not entered"}</span></p>
              <p className="num text-sm text-ink-2">{inr(b.budget_2026_inr)}</p>
              <Call call={b.verdict.call} title={b.verdict.reason} />
            </li>
          ))}
        </ul>
      </Section>
    </WithCopilot>
  );
}
