// Display formatting only. Numbers are computed elsewhere; these never change a value, only how it reads.
const IN = "en-IN";

export const int = (v: number | null | undefined) => (v == null ? "–" : Math.round(v).toLocaleString(IN));
export const inr = (v: number | null | undefined) => (v == null ? "–" : `₹${Math.round(v).toLocaleString(IN)}`);
export const pct = (v: number | null | undefined, digits = 0) =>
  v == null ? "–" : `${(v * 100).toFixed(digits)}%`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "2025-04-20" -> "20 Apr 2025"
export function day(iso: string, withYear = true) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}
