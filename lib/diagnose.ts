// Per-channel journey conversions and the bottleneck (the people step with the lowest conversion).
import type { ChannelStats } from "./metrics";

export type Conv = { step: string; from: string; to: string; rate: number | null };

export function conversions(c: Pick<ChannelStats, "known_people" | "registrations" | "confirmed" | "attended">, eventHeld: boolean): Conv[] {
  const r = (a: number, b: number) => (b ? a / b : null);
  const out: Conv[] = [
    { step: "registered", from: "Known person", to: "Registered", rate: r(c.registrations, c.known_people) },
    { step: "confirmed", from: "Registered", to: "Confirmed", rate: r(c.confirmed, c.registrations) },
  ];
  if (eventHeld) out.push({ step: "came", from: "Confirmed", to: "Came", rate: r(c.attended, c.confirmed) });
  return out;
}

export function bottleneck(c: Parameters<typeof conversions>[0], eventHeld: boolean) {
  return conversions(c, eventHeld).filter((x) => x.rate != null).sort((a, b) => a.rate! - b.rate!)[0] ?? null;
}
