import type { FunnelStep } from "@/lib/metrics";
import { int, pct } from "@/lib/format";

const META: Record<string, { label: string; def: string }> = {
  saw: { label: "Saw", def: "Ad and post impressions" },
  visited: { label: "Visited", def: "Landing-page sessions" },
  "known person": { label: "Known person", def: "External people who identified themselves" },
  registered: { label: "Registered", def: "Registrations made" },
  confirmed: { label: "Confirmed", def: "Latest status is confirmed" },
  came: { label: "Came", def: "Verified external check-ins credited to a campaign" },
};

// The people step with the lowest conversion. "came" only counts once the event has happened.
export function biggestDrop(steps: FunnelStep[], eventHeld: boolean) {
  return steps
    .filter((s) => s.step_order >= 4 && s.conversion != null && (eventHeld || s.step !== "came"))
    .sort((a, b) => a.conversion! - b.conversion!)[0] ?? null;
}

function Row({ s, max, muted }: { s: FunnelStep; max: number; muted?: boolean }) {
  const m = META[s.step];
  return (
    <li className="group">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm">
          <span className="font-medium text-ink">{m.label}</span>
          <span className="ml-2 text-ink-3">{m.def}</span>
        </p>
        <span className={`num text-base font-medium ${muted ? "text-ink-2" : "text-ink"}`}>{int(s.value)}</span>
      </div>
      <div className="mt-2 h-2 w-full">
        <div
          className={`h-full rounded-r-[4px] transition-[width] duration-500 ease-out ${muted ? "bg-line" : "bg-ink-2"}`}
          style={{ width: `${max ? Math.max((s.value / max) * 100, s.value ? 0.4 : 0) : 0}%` }}
        />
      </div>
    </li>
  );
}

function Step({ s, drop, note }: { s: FunnelStep; drop: boolean; note?: string }) {
  return (
    <li aria-hidden={false} className="flex items-center gap-2 py-2.5 pl-0.5 text-xs">
      <span className={`h-3 w-px ${drop ? "bg-call-stop" : "bg-line"}`} />
      {note ? (
        <span className="text-ink-3">{note}</span>
      ) : (
        <span className={drop ? "font-medium text-call-stop" : "text-ink-3"}>
          <span className="num">{pct(s.conversion, s.conversion != null && s.conversion < 0.1 ? 1 : 0)}</span> moved on
          {drop && " · biggest drop"}
        </span>
      )}
    </li>
  );
}

export function FunnelBars({ steps, eventHeld }: { steps: FunnelStep[]; eventHeld: boolean }) {
  const anon = steps.filter((s) => s.step_order <= 2);
  const people = steps.filter((s) => s.step_order >= 3);
  const drop = biggestDrop(steps, eventHeld);

  return (
    <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div>
        <p className="mb-4 text-xs font-medium uppercase tracking-wider text-ink-3">Platform counts · not people</p>
        <ol>
          <Row s={anon[0]} max={anon[0].value} muted />
          <Step s={anon[1]} drop={false} />
          <Row s={anon[1]} max={anon[0].value} muted />
        </ol>
        <p className="mt-4 text-xs text-ink-3">
          Anonymous counts from ad platforms and analytics. They cannot be matched to people, so the journey
          below starts again from known people.
        </p>
      </div>

      <div>
        <p className="mb-4 text-xs font-medium uppercase tracking-wider text-ink-3">People</p>
        <ol>
          {people.map((s, i) => (
            <FragmentRow key={s.step} s={s} first={i === 0} max={people[0].value} drop={drop?.step === s.step} eventHeld={eventHeld} />
          ))}
        </ol>
      </div>
    </div>
  );
}

function FragmentRow({ s, first, max, drop, eventHeld }: { s: FunnelStep; first: boolean; max: number; drop: boolean; eventHeld: boolean }) {
  return (
    <>
      {!first && <Step s={s} drop={drop} note={s.step === "came" && !eventHeld ? "The event is on 12–13 Apr" : undefined} />}
      <Row s={s} max={max} />
    </>
  );
}
