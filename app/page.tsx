import { WithCopilot } from "@/components/WithCopilot";
import { Alerts } from "@/components/Alerts";
import { FunnelBars, biggestDrop } from "@/components/FunnelBars";
import { Headline } from "@/components/Headline";
import { PaceChart } from "@/components/PaceChart";
import { loadAlerts } from "@/lib/alerts";
import { PageHeader, Section } from "@/components/PageHeader";
import { resolveAsOf } from "@/lib/as-of";
import { getDb } from "@/lib/db";
import { day, int, pct } from "@/lib/format";
import { HISTORY_END, metrics } from "@/lib/metrics";
import { curveFrom, loadPace } from "@/lib/pace";
import { projectAttendance } from "@/lib/projection";
import { overviewTakeaway } from "@/lib/takeaways";

const EVENT_START = "2025-04-12";

export default async function OverviewPage({ searchParams }: PageProps<"/">) {
  const asOf = resolveAsOf((await searchParams).asOf);
  const db = await getDb();
  const m = metrics(db);
  const eventHeld = asOf >= EVENT_START;
  const [o, channels, funnel, pace] = await Promise.all([m.overview(asOf), m.channels(asOf), m.funnel(asOf), loadPace(db, asOf)]);
  const alerts = await loadAlerts(db, asOf, { channels, pace: pace.now });
  const asOfQs = asOf === HISTORY_END ? "" : `?asOf=${asOf}`;

  let projection = null;
  if (!eventHeld) {
    const [benchmark, daily] = await Promise.all([m.channels(HISTORY_END), m.trend(HISTORY_END, "registrations", "day")]);
    projection = projectAttendance(channels, benchmark, curveFrom(daily), asOf);
  }
  const drop = biggestDrop(funnel, eventHeld);

  return (
    <WithCopilot>
      <PageHeader question="Are we getting enough people through the door?" takeaway={overviewTakeaway(o, channels)} />

      <Section title="The numbers that matter" shows={`Totals up to the end of ${day(asOf)}, against the ${o.target_version?.toLowerCase() ?? "plan"} in force on that date.`}>
        <Headline
          attendees={o.attendees} visitorsGoal={o.visitors_goal} eventHeld={eventHeld}
          registrations={o.registrations} registrationGoal={o.registration_goal}
          showUp={o.show_up} spend={o.spend} budget={o.budget} costPerAttendee={o.cost_per_attendee}
          walkIns={o.walk_ins} attributed={o.attributed} confirmed={o.confirmed}
          targetVersion={o.target_version} projection={projection}
        />
      </Section>

      <Section
        title="Where we lose people"
        shows={drop
          ? `Each step of the journey and how many moved on. The biggest loss among people is at “${drop.step}”: only ${pct(drop.conversion)} moved on.`
          : "Each step of the journey and how many moved on."}
      >
        <FunnelBars steps={funnel} eventHeld={eventHeld} />
      </Section>

      <Section
        title="Are we on pace?"
        shows={pace.now
          ? `Registrations so far against where the goal says we should be, shaped by the 2025 sign-up curve. As of ${day(asOf)}: ${int(pace.now.actual)} registered vs ${int(pace.now.expected)} expected (${pct(pace.now.ratio)} of pace).`
          : "Registrations so far against where the goal says we should be."}
      >
        <PaceChart series={pace.series} asOf={asOf} alarmRatio={pace.params.alarm_ratio} />
        <p className="mt-3 text-xs text-ink-3">
          Checkpoint: by {day(pace.checkpoint.date)}, six weeks before the event, 2025 had {pct(pace.checkpoint.share, 1)} of its final registrations.
        </p>
      </Section>

      <Section title="What needs attention" shows="Decision rules that are triggered right now, with the numbers that triggered them. Edit the rules on the Data and rules page.">
        <Alerts alerts={alerts} asOf={asOf} asOfQs={asOfQs} />
      </Section>
    </WithCopilot>
  );
}
