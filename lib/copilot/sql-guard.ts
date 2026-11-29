// Guard for the copilot's query_readonly tool. Defence in depth:
//   1. this text check (one SELECT, allow-listed relations only, no dangerous functions),
//   2. the query runs wrapped as a subquery with a row limit,
//   3. inside a READ ONLY transaction with a statement timeout (lib/db.ts readOnly), then rolled back.

export const ALLOWED_RELATIONS = [
  "event", "targets", "campaigns", "people", "interactions", "registrations",
  "v_daily_marketing", "v_reg_history", "v_checkins",
] as const;
export const ALLOWED_FUNCTIONS = [
  "cutoff", "ist_date", "m_attendance", "m_attendees", "m_latest_status", "m_status_counts", "m_channel_stats",
  "m_targets", "m_overview", "m_funnel", "m_day_overlap", "m_engagement_lift", "m_trend",
] as const;

// Raw tables with import-retry duplicates, app tables (user text), the original snapshot and system catalogs.
const BLOCKED = [
  /(?<![\w.])daily_marketing\b/i, /(?<![\w.])registration_history\b/i, /(?<![\w.])checkins\b/i,
  /\btasks\b/i, /\bchat_messages\b/i, /\bscenarios\b/i, /\bcampaign_plans\b/i, /\brules\b/i,
  /\borig\s*\./i, /\bpg_\w+/i, /\binformation_schema\b/i, /\bpublic\s*\./i,
];
const WRITE_OR_SESSION = /\b(insert|update|delete|merge|drop|alter|create|grant|revoke|truncate|copy|call|do|execute|prepare|deallocate|listen|notify|unlisten|vacuum|analyze|cluster|reindex|refresh|set|reset|lock|comment|security|into|begin|commit|rollback|savepoint|discard|load|import)\b/i;
const DANGEROUS_FN = /\b(set_config|current_setting|dblink\w*|lo_\w+|query_to_xml\w*|table_to_xml\w*|xpath|txid_\w+|nextval|setval|currval)\s*\(/i;

export const ROW_LIMIT = 200;

export function checkSql(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) throw new Error("sql is required");
  const sql = raw.trim().replace(/;\s*$/, "");
  if (sql.length > 4000) throw new Error("Query too long (4,000 characters max)");
  if (/--|\/\*/.test(sql)) throw new Error("Comments are not allowed in queries");
  if (sql.includes(";")) throw new Error("Only one statement is allowed");
  if (!/^(select|with)\b/i.test(sql)) throw new Error("Only SELECT queries are allowed");
  if (WRITE_OR_SESSION.test(sql)) throw new Error(`Keyword not allowed: ${sql.match(WRITE_OR_SESSION)![0]}`);
  if (DANGEROUS_FN.test(sql)) throw new Error(`Function not allowed: ${sql.match(DANGEROUS_FN)![1]}`);
  for (const b of BLOCKED) {
    if (b.test(sql)) {
      const hit = sql.match(b)![0];
      throw new Error(`${hit} is not queryable here. Use v_daily_marketing, v_reg_history or v_checkins (deduplicated) or the m_* functions.`);
    }
  }
  // Every relation after FROM / JOIN must be allow-listed (functions with arguments, or CTE names defined in the query).
  const ctes = new Set([...sql.matchAll(/(?:with|,)\s+([a-z_]\w*)\s+as\s*\(/gi)].map((m) => m[1].toLowerCase()));
  for (const m of sql.matchAll(/\b(?:from|join)\s+([a-z_][\w.]*)/gi)) {
    const name = m[1].toLowerCase();
    if (ctes.has(name) || (ALLOWED_RELATIONS as readonly string[]).includes(name) || (ALLOWED_FUNCTIONS as readonly string[]).includes(name)) continue;
    if (name === "lateral" || name === "unnest" || name === "generate_series") continue;
    throw new Error(`${m[1]} is not an allowed table. Allowed: ${ALLOWED_RELATIONS.join(", ")}, and functions ${ALLOWED_FUNCTIONS.join(", ")}.`);
  }
  return `select * from (${sql}) q limit ${ROW_LIMIT + 1}`;
}
