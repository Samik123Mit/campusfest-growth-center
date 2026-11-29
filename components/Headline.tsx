import type { ReactNode } from "react";
import { Num } from "./Num";
import { inr, int, pct } from "@/lib/format";

// Progress toward a goal. The track is a lighter step of the fill; a tick marks the goal when exceeded.
export function Meter({ value, goal, tone = "ink", label }: { value: number; goal: number | null; tone?: "ink" | "accent"; label: string }) {
  if (!goal) return null;
  const ratio = value / goal;
  return (
    <div role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={goal} className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-line-2">
      <div
        className={`h-full rounded-full transition-[width] duration-500 ease-out ${tone === "accent" ? "bg-accent" : "bg-ink"}`}
        style={{ width: `${Math.min(ratio, 1) * 100}%` }}
      />
    </div>
  );
}

function Cell({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col py-5">
      <dt className="text-sm text-ink-3">{label}</dt>
      <dd className="mt-2">{children}</dd>
      {note && <dd className="mt-auto pt-2 text-xs text-ink-3">{note}</dd>}
    </div>
  );
}

export type HeadlineData = {
  attendees: number; visitorsGoal: number | null; eventHeld: boolean;
  registrations: number; registrationGoal: number | null;
  showUp: number | null; spend: number; budget: number | null;
  costPerAttendee: number | null; walkIns: number; attributed: number; confirmed: number;
  targetVersion: string | null;
  projection: { projected: number; assumptions: string[] } | null;
};

export function Headline(d: HeadlineData) {
  const gap = d.visitorsGoal != null ? d.visitorsGoal - d.attendees : null;
  return (
    <div className="grid gap-x-10 border-b border-line lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {/* Hero: the north-star number */}
      <div className="border-b border-line py-6 lg:border-b-0 lg:border-r lg:pr-10">
        <p className="text-sm text-ink-3">People who came</p>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-3">
          <Num value={d.attendees} className="text-3xl font-semibold text-ink" />
          <span className="text-base text-ink-3">
            of <span className="num text-ink-2">{int(d.visitorsGoal)}</span> goal
          </span>
        </p>
        <Meter value={d.attendees} goal={d.visitorsGoal} label="People who came against the visitors goal" />
        <p className="mt-3 text-sm text-ink-2">
          {!d.eventHeld
            ? "The event is on 12–13 Apr; nobody has checked in yet."
            : gap != null && gap > 0
              ? <><span className="num">{int(gap)}</span> short of the goal. <span className="num">{int(d.attributed)}</span> came through a campaign, <span className="num">{int(d.walkIns)}</span> walked in.</>
              : <>Goal met. <span className="num">{int(d.attributed)}</span> came through a campaign, <span className="num">{int(d.walkIns)}</span> walked in.</>}
        </p>
        {d.projection && (
          <div className="mt-5 rounded-md border border-line bg-surface px-4 py-3">
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-ink-2">Projected final attendance</span>
              <Num value={d.projection.projected} className="text-lg font-semibold" />
            </p>
            <p className="mt-1 text-xs text-ink-3">
              <span className="font-medium uppercase tracking-wider text-[0.6875rem]">Assumptions</span>{" "}
              {d.projection.assumptions.join(" ")}
            </p>
          </div>
        )}
      </div>

      {/* Ledger: supporting numbers, hairline-divided */}
      <dl className="grid grid-cols-2 sm:grid-cols-3 [&>div]:pr-6 [&>div:nth-child(-n+3)]:border-b [&>div:nth-child(-n+3)]:border-line max-sm:[&>div:nth-child(3)]:border-b max-sm:[&>div:nth-child(4)]:border-b max-sm:[&>div:nth-child(4)]:border-line">
        <Cell label="Registrations" note={<>Goal <span className="num">{int(d.registrationGoal)}</span>{d.targetVersion ? ` · ${d.targetVersion.replace("Attendee ", "")}` : ""}</>}>
          <Num value={d.registrations} className="text-xl font-semibold" />
          <Meter value={d.registrations} goal={d.registrationGoal} label="Registrations against goal" />
        </Cell>
        <Cell label="Show-up rate" note={d.eventHeld ? <>of <span className="num">{int(d.confirmed)}</span> confirmed sign-ups</> : "Known after the event"}>
          <Num value={d.eventHeld ? d.showUp : null} as="pct" className="text-xl font-semibold" />
        </Cell>
        <Cell label="Cost per person" note="Spend ÷ everyone who came">
          <Num value={d.eventHeld ? d.costPerAttendee : null} as="inr" className="text-xl font-semibold" />
        </Cell>
        <Cell label="Budget spent" note={<>of <span className="num">{inr(d.budget)}</span> · {pct(d.budget ? d.spend / d.budget : null)}</>}>
          <Num value={d.spend} as="inr" className="text-xl font-semibold" />
          <Meter value={d.spend} goal={d.budget} tone="accent" label="Spend against budget" />
        </Cell>
        <Cell label="Confirmed sign-ups" note="Latest status is confirmed">
          <Num value={d.confirmed} className="text-xl font-semibold" />
        </Cell>
        <Cell label="Walk-ins" note="Came without registering; no channel credited">
          <Num value={d.eventHeld ? d.walkIns : null} className="text-xl font-semibold" />
        </Cell>
      </dl>
    </div>
  );
}
