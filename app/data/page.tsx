import { AddCheckin, EditSpend, ResetButton, RulesEditor, SetStatus } from "@/components/DataEditors";
import { PageHeader, Section } from "@/components/PageHeader";
import { sourceCounts } from "@/lib/data-edits";
import { getDb } from "@/lib/db";
import { int } from "@/lib/format";
import type { Rule } from "@/lib/rules";

// Reads live data on every request; never prerender at build time.
export const dynamic = "force-dynamic";

const COUNTING = [
  ["Remove import-retry duplicates", "Rows that repeat with the same ID are counted once: activity_id, history_id and event_id."],
  ["Join on IDs, never names", "Two people can share a name. Names are display labels only."],
  ["Latest status wins", "Each registration takes its most recent status on or before the as-of date. A new status is not a new person."],
  ["Real attendance", "A unique attendee is an external person with at least one check-in that was admitted and verified. Internal, staff and test people never count."],
  ["Credit the registration's channel", "An attendee is credited to the campaign on their registration. Check-ins without a registration are walk-ins: counted in the total, credited to no channel."],
  ["No looking ahead", "A date means the end of that day in India time. Nothing that happened later, including a later target, appears in that snapshot."],
  ["Platform counts are not people", "Impressions, reach, sessions and registration starts are anonymous counts and never prove attendance."],
];

export default async function DataPage() {
  const db = await getDb();
  const [counts, rules, channels] = await Promise.all([
    sourceCounts(db),
    db.query<Rule>("select * from rules order by sort"),
    db.query<{ id: string; name: string }>("select campaign_id id, campaign_name name from campaigns order by campaign_id"),
  ]);
  const dups = counts.reduce((s, c) => s + c.raw - c.unique_rows, 0);
  const edited = counts.reduce((s, c) => s + c.edited, 0);

  return (
    <>
      <PageHeader
        question="What data are we using, and can we trust it?"
        takeaway={{
          text: `${int(counts.reduce((s, c) => s + c.unique_rows, 0))} records after removing ${int(dups)} duplicates; ${edited ? `${int(edited)} rows were edited in this app` : "nothing has been edited since the original import"}.`,
          basedOn: "row counts of the source tables and their original copy",
        }}
        aside={<ResetButton edited={edited} />}
      />

      <Section title="Source tables" shows="Rows as imported from Attendee Dataset.xlsx, duplicates removed, and rows changed in this app.">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-ink-3">
                {["Table", "Rows imported", "Duplicates removed", "Rows used", "Edited here"].map((h, i) => (
                  <th key={h} scope="col" className={`py-2.5 font-normal ${i ? "text-right" : "text-left"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {counts.map((c) => (
                <tr key={c.table_name} className="border-b border-line-2">
                  <td className="py-2.5 text-ink">{c.label}</td>
                  <td className="num py-2.5 text-right">{int(c.raw)}</td>
                  <td className={`num py-2.5 text-right ${c.raw - c.unique_rows ? "text-ink" : "text-ink-3"}`}>{int(c.raw - c.unique_rows)}</td>
                  <td className="num py-2.5 text-right">{int(c.unique_rows)}</td>
                  <td className={`num py-2.5 text-right ${c.edited ? "font-medium text-call-change" : "text-ink-3"}`}>{int(c.edited)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Edit records" shows="Changes are saved to the database. Every page and the copilot use them on the next request. Reset restores the original data.">
        <div className="grid gap-5 lg:grid-cols-3">
          <EditSpend channels={channels} />
          <AddCheckin />
          <SetStatus />
        </div>
      </Section>

      <Section title="How we count a real attendee" shows="The cleaning rules every number in this app follows, from the dataset's own read-me.">
        <ol className="grid gap-x-10 gap-y-4 md:grid-cols-2">
          {COUNTING.map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="num mt-0.5 text-sm text-ink-4">{String(i + 1).padStart(2, "0")}</span>
              <div><p className="text-sm font-medium text-ink">{t}</p><p className="text-sm text-ink-2">{d}</p></div>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Decision rules" shows="The thresholds behind “Our call”, the alerts and the bets. Edit a number and save; the Campaigns page and alerts change straight away.">
        <RulesEditor rules={rules} />
      </Section>
    </>
  );
}
