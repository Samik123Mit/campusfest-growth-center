import Link from "next/link";
import { notFound } from "next/navigation";
import { Call } from "@/components/Call";
import { DailyLine } from "@/components/DailyLine";
import { FunnelBars } from "@/components/FunnelBars";
import { PageHeader, Section } from "@/components/PageHeader";
import { resolveAsOf } from "@/lib/as-of";
import { loadCampaigns } from "@/lib/campaigns";
import { getDb } from "@/lib/db";
import { bottleneck, conversions } from "@/lib/diagnose";
import { day, inr, int, pct } from "@/lib/format";
import { HISTORY_END, metrics } from "@/lib/metrics";
import { overdueDays, taskStore } from "@/lib/tasks";

export default async function CampaignDetail({ params, searchParams }: PageProps<"/campaigns/[id]">) {
  const { id } = await params;
  if (!/^C\d{2}$/.test(id)) notFound();
  const asOf = resolveAsOf((await searchParams).asOf);
  const qs = asOf === HISTORY_END ? "" : `?asOf=${asOf}`;
  const db = await getDb();
  const m = metrics(db);
  const { rows } = await loadCampaigns(db, asOf);
  const c = rows.find((r) => r.campaign_id === id);
  if (!c) notFound();
  const eventHeld = asOf >= "2025-04-12";
  const [spend, starts, funnel, tasks] = await Promise.all([
    m.trend(asOf, "spend", "day", id), m.trend(asOf, "registration_starts", "day", id), m.funnel(asOf, id),
    taskStore(db).list({ campaign_id: id }),
  ]);

  const ranked = rows.filter((r) => r.cost_per_attendee != null).sort((a, b) => a.cost_per_attendee! - b.cost_per_attendee!);
  const best = ranked[0] && ranked[0].campaign_id !== id ? ranked[0] : ranked[1];
  const weak = bottleneck(c, eventHeld);
  const mine = conversions(c, eventHeld);
  const theirs = best ? conversions(best, eventHeld) : [];

  const takeaway = weak
    ? `${c.campaign_name} loses the most people at ${weak.from.toLowerCase()} → ${weak.to.toLowerCase()} (${pct(weak.rate)} moved on)` +
      (best ? `; ${best.campaign_name}, the cheapest channel per person, moves ${pct(theirs.find((t) => t.step === weak.step)?.rate)} there.` : ".")
    : `No sign-ups for ${c.campaign_name} yet as of ${day(asOf)}.`;

  return (
    <>
      <p className="mb-4 text-sm"><Link href={`/campaigns${qs}`} className="text-ink-3 hover:text-ink">← All channels</Link></p>
      <PageHeader
        question={`Where does ${c.campaign_name} lose people?`}
        takeaway={{ text: takeaway, basedOn: `get_funnel and compare_campaigns for ${id} as of ${day(asOf)}` }}
        aside={<div className="text-right"><Call call={c.verdict.call} /><p className="mt-1 max-w-xs text-xs text-ink-3">{c.verdict.reason}</p></div>}
      />

      <dl className="mb-12 grid grid-cols-2 gap-y-5 border-y border-line py-5 sm:grid-cols-4 lg:grid-cols-7">
        {[
          ["Owner", c.owner_name, false], ["Spent", inr(c.spend), true], ["Registered", int(c.registrations), true],
          ["Confirmed", int(c.confirmed), true], ["Came", int(c.attended), true], ["Show-up", pct(c.show_up), true],
          ["Cost per person", inr(c.cost_per_attendee), true],
        ].map(([k, v, n]) => (
          <div key={k as string}><dt className="text-xs text-ink-3">{k}</dt><dd className={`mt-1 text-lg font-semibold ${n ? "num" : ""}`}>{v}</dd></div>
        ))}
      </dl>

      <Section title="Daily trend" shows="Spend and registration starts per day, on separate scales. Registration starts are anonymous platform counts.">
        <div className="grid gap-8 md:grid-cols-2">
          <DailyLine title="Spend per day" points={spend} fmt={inr} />
          <DailyLine title="Registration starts per day" points={starts} fmt={int} tone="accent" />
        </div>
      </Section>

      <Section title="The bottleneck" shows={best ? `Share of people who moved on at each step, next to ${best.campaign_name} (lowest cost per person).` : "Share of people who moved on at each step."}>
        <table className="w-full max-w-2xl border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-ink-3">
              <th scope="col" className="py-2 text-left font-normal">Step</th>
              <th scope="col" className="py-2 text-right font-normal">{c.campaign_name}</th>
              {best && <th scope="col" className="py-2 text-right font-normal">{best.campaign_name}</th>}
              {best && <th scope="col" className="py-2 text-right font-normal">Gap</th>}
            </tr>
          </thead>
          <tbody>
            {mine.map((s) => {
              const o = theirs.find((t) => t.step === s.step)?.rate ?? null;
              const isWeak = weak?.step === s.step;
              return (
                <tr key={s.step} className="border-b border-line-2">
                  <td className={`py-2.5 ${isWeak ? "font-medium text-call-stop" : "text-ink-2"}`}>{s.from} → {s.to}{isWeak && " · bottleneck"}</td>
                  <td className="num py-2.5 text-right">{pct(s.rate)}</td>
                  {best && <td className="num py-2.5 text-right text-ink-2">{pct(o)}</td>}
                  {best && <td className="num py-2.5 text-right text-ink-2">{s.rate != null && o != null ? `${Math.round((s.rate - o) * 100) > 0 ? "+" : ""}${Math.round((s.rate - o) * 100)} pts` : "–"}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      <Section title="Journey for this channel" shows="The same steps as the Overview, for this channel only.">
        <FunnelBars steps={funnel} eventHeld={eventHeld} />
      </Section>

      <Section title="Tasks for this channel" shows="Open and finished work linked to this channel.">
        {tasks.length ? (
          <ul className="divide-y divide-line-2 border-y border-line text-sm">
            {tasks.map((t) => (
              <li key={t.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                <span className="text-ink">{t.title}</span>
                <span className="text-ink-3">{t.owner ?? "Unassigned"} · {t.status.replace("_", " ")}{t.due_date ? ` · due ${day(t.due_date)}` : ""}{overdueDays(t, asOf) ? ` · ${overdueDays(t, asOf)} days overdue` : ""}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-3">No tasks linked to {c.campaign_name} yet. Create one from an alert, the copilot or the Tasks page.</p>}
      </Section>
    </>
  );
}
