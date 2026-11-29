import type { Call as CallT } from "@/lib/rules";

const CLS: Record<CallT, string> = {
  "Scale up": "text-call-scale",
  Keep: "text-call-keep",
  Change: "text-call-change",
  Stop: "text-call-stop",
  "No data": "text-ink-3",
};
const DOT: Record<CallT, string> = {
  "Scale up": "bg-call-scale", Keep: "bg-call-keep", Change: "bg-call-change", Stop: "bg-call-stop", "No data": "bg-ink-4",
};

// "Our call" in coloured words, with a dot so meaning never rests on colour alone (the word carries it).
export function Call({ call, title }: { call: CallT; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1.5 text-sm font-medium ${CLS[call]}`}>
      <span className={`size-1.5 rounded-full ${DOT[call]}`} aria-hidden />
      {call}
    </span>
  );
}
