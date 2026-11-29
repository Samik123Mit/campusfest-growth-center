// Grounding check: every number in the copilot's answer must appear in a tool result (or the user's
// own words). Numbers that do not are reported, and the model gets one chance to fix them.

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
const DATE_RE = new RegExp(`\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b\\d{1,2}(?:–\\d{1,2})?\\s+(?:${MONTHS})[a-z]*\\.?(?:\\s+\\d{4})?|\\b(?:${MONTHS})[a-z]*\\s+\\d{1,2}(?:,?\\s+\\d{4})?`, "gi");
const NUM_RE = /(?<![\w.])[-+−]?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|lakh|lakhs|l)\b)?/gi;

function parse(tok: string): number | null {
  let t = tok.toLowerCase().replace(/[,\s]/g, "").replace("−", "-");
  let mult = 1;
  if (t.endsWith("lakhs")) { mult = 100000; t = t.slice(0, -5); }
  else if (t.endsWith("lakh")) { mult = 100000; t = t.slice(0, -4); }
  else if (t.endsWith("k")) { mult = 1000; t = t.slice(0, -1); }
  else if (t.endsWith("l")) { mult = 100000; t = t.slice(0, -1); }
  const n = Number(t);
  return Number.isFinite(n) ? Math.abs(n * mult) : null;
}

export function numbersIn(text: string): number[] {
  const clean = text.replace(DATE_RE, " ");
  return [...clean.matchAll(NUM_RE)].map((m) => parse(m[0])).filter((n): n is number => n != null);
}

// Every number found anywhere in tool outputs, plus forms a writer may legitimately use for it.
export function allowedNumbers(sources: unknown[], extraText: string[] = []) {
  const set = new Set<number>();
  const add = (n: number) => {
    const a = Math.abs(n);
    set.add(a);
    set.add(Math.round(a));
    set.add(Math.round(a * 10) / 10);
    if (a <= 1.5) { set.add(Math.round(a * 100)); set.add(Math.round(a * 1000) / 10); }  // ratios shown as %
    if (a >= 1000) { set.add(Math.round(a / 1000)); set.add(Math.round(a / 100) / 10); }  // ₹30k style
    if (a >= 100000) set.add(Math.round(a / 10000) / 10);                                // 2.7 lakh style
  };
  const walk = (v: unknown) => {
    if (typeof v === "number") add(v);
    else if (typeof v === "string") numbersIn(v).forEach(add);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  sources.forEach(walk);
  extraText.forEach((t) => numbersIn(t).forEach(add));
  return set;
}

// Small counts (steps, weeks, "2 channels") and the years in play are always fine.
export function ungrounded(answer: string, allowed: Set<number>) {
  const out = new Set<number>();
  for (const n of numbersIn(answer)) {
    if (n <= 12 || n === 2025 || n === 2026 || allowed.has(n) || allowed.has(Math.round(n))) continue;
    out.add(n);
  }
  return [...out];
}
