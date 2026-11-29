import { HISTORY_END, HISTORY_START } from "./metrics";

// The as-of date lives in the URL (?asOf=YYYY-MM-DD). Anything missing or invalid falls back to the
// last day of history; anything outside the records is clamped to them.
export function resolveAsOf(raw: string | string[] | undefined): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) return HISTORY_END;
  if (v < HISTORY_START) return HISTORY_START;
  if (v > HISTORY_END) return HISTORY_END;
  return v;
}
