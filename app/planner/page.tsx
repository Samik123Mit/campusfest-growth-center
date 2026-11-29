import { PageHeader, Section } from "@/components/PageHeader";
import { Planner, ScenarioTable, type Line } from "@/components/Planner";
import { resolveAsOf } from "@/lib/as-of";
import { getDb } from "@/lib/db";
import { inr, int } from "@/lib/format";
import { HISTORY_END, metrics } from "@/lib/metrics";
import { simulate } from "@/lib/model";
import { planStore } from "@/lib/plans";
import { scenarioStore } from "@/lib/scenarios";

export default async function PlannerPage({ searchParams }: PageProps<"/planner">) {
  const asOf = resolveAsOf((await searchParams).asOf);
  const db = await getDb();
  const m = metrics(db);
  // The model's 2025 inputs are the full-season actuals; the planner is about 2026.
  const [baseline, o, plans, scenarios, target] = await Promise.all([
    m.channels(HISTORY_END), m.overview(HISTORY_END), planStore(db).list(), scenarioStore(db).list(), m.targets(asOf),
  ]);
  const cap = target?.marketing_budget_inr ?? 300000;
  const lines: Line[] = plans.filter((p) => p.kind === "channel" || p.budget_2026_inr > 0)
    .map((p) => ({ id: p.campaign_id, name: p.name, owner: p.owner_name, planBudget: p.budget_2026_inr, kind: p.kind }));

  const runs = scenarios.map((s) => ({ s, p: simulate(baseline, { budgets: s.budgets, elasticity: s.elasticity, lift: s.lift, walkIns: s.walk_ins, extras: s.extras }) }));
  const base = runs.find((r) => r.s.name === "Base")?.p;
  const table = [
    { name: "2025 actual", spend: o.spend, attendees: o.attendees, cost: o.cost_per_attendee, elasticity: "–", lift: "–", walkIns: int(o.walk_ins), extras: "–" },
    ...runs.map(({ s, p }) => ({
      name: s.name, spend: p.total_spend, attendees: p.total_attendees, cost: p.cost_per_attendee,
      elasticity: String(s.elasticity), lift: `${s.lift >= 0 ? "+" : ""}${Math.round(s.lift * 100)} pts`, walkIns: int(s.walk_ins), extras: p.extras_total ? int(p.extras_total) : "–",
    })),
  ];

  return (
    <>
      <PageHeader
        question="Where should the next rupee go?"
        takeaway={{
          text: base
            ? `The Base plan spends ${inr(base.total_spend)} for a projected ${int(base.total_attendees)} people at ${inr(base.cost_per_attendee)} each, against ${int(o.attendees)} at ${inr(o.cost_per_attendee)} in 2025.`
            : `2025: ${int(o.attendees)} people at ${inr(o.cost_per_attendee)} each.`,
          basedOn: "simulate_budget on the Base scenario and get_overview as of 20 Apr 2025",
        }}
      />
      <Section title="Budget by channel" shows={`Move a slider and the projection updates. The total can't go over the ${inr(cap)} budget in force. 2025 figures are full-season actuals.`}>
        <Planner lines={lines} baseline={baseline} scenarios={scenarios} cap={cap} actual2025={{ spend: o.spend, attendees: o.attendees }} asOf={asOf} />
      </Section>
      <Section title="Compare scenarios" shows="2025 as it happened next to each saved plan, all projected with the same model. Lowest cost per person is green.">
        <ScenarioTable rows={table} />
      </Section>
    </>
  );
}
