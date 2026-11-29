// Typed access to the SQL metrics layer (db/migrations/003_metrics.sql).
// Pages and copilot tools both go through here, so they can never disagree.
import type { Db } from "./db";

export const HISTORY_START = "2025-01-15";
export const HISTORY_END = "2025-04-20";

export function parseAsOf(v: unknown): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
    throw new Error(`as_of must be a date like 2025-04-20, got ${JSON.stringify(v)}`);
  }
  return v;
}

export const inHistory = (asOf: string) => asOf >= HISTORY_START && asOf <= HISTORY_END;

const CAMPAIGN_ID = /^[A-Z]\d{2}$/;
function campaign(id?: string | null) {
  if (id == null || id === "") return null;
  if (!CAMPAIGN_ID.test(id)) throw new Error(`Unknown campaign id ${JSON.stringify(id)}`);
  return id;
}

export type ChannelStats = {
  campaign_id: string; campaign_name: string; channel: string; owner_name: string;
  spend: number; impressions: number; clicks: number; sessions: number; registration_starts: number;
  known_people: number; registrations: number; confirmed: number; attended: number;
  show_up: number | null; cost_per_attendee: number | null; cost_per_confirmed: number | null;
};

export type Overview = {
  as_of: string; attendees: number; attributed: number; walk_ins: number; known_people: number;
  registrations: number; confirmed: number; show_up: number | null; spend: number;
  cost_per_attendee: number | null; cost_per_confirmed: number | null;
  target_version: string | null; visitors_goal: number | null; registration_goal: number | null;
  identified_people_goal: number | null; budget: number | null;
};

export type FunnelStep = { step_order: number; step: string; value: number; unit: string; conversion: number | null };
export type Targets = {
  target_version: string; effective_at: string; unique_external_visitors_goal: number;
  registration_goal: number; identified_external_people_goal: number; marketing_budget_inr: number;
};
export type DayOverlap = {
  day1: string; day2: string; day1_people: number; day2_people: number; both_days: number;
  day1_only: number; day2_only: number; either_day: number;
};
export type LiftRow = { cohort: "with" | "without"; people: number; attended: number; rate: number | null };
export type TrendPoint = { period: number; period_start: string; period_end: string; value: number; cumulative: number };

export const TREND_METRICS = [
  "spend", "impressions", "clicks", "sessions", "registration_starts", "registrations", "confirmed", "attendees",
] as const;
export type TrendMetric = (typeof TREND_METRICS)[number];

export const ENGAGEMENT_EVENTS = [
  "page_visit", "registration_start", "brochure_download", "nurture_email_sent", "nurture_email_opened",
  "nurture_email_clicked", "opted_out", "event_question_submitted",
] as const;

// Dates come back as Date (pg) or string (PGlite); normalise to YYYY-MM-DD.
function day(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

export function metrics(db: Db) {
  return {
    overview: async (asOf: string) =>
      (await db.query<Overview>("select * from m_overview($1::date)", [parseAsOf(asOf)])).map((r) => ({ ...r, as_of: day(r.as_of) }))[0],

    channels: (asOf: string) =>
      db.query<ChannelStats>("select * from m_channel_stats($1::date)", [parseAsOf(asOf)]),

    funnel: (asOf: string, campaignId?: string | null) =>
      db.query<FunnelStep>("select * from m_funnel($1::date, $2)", [parseAsOf(asOf), campaign(campaignId)]),

    targets: async (asOf: string) =>
      (await db.query<Targets>("select * from m_targets($1::date)", [parseAsOf(asOf)]))[0] ?? null,

    statusCounts: (asOf: string) =>
      db.query<{ status: string; n: number }>("select * from m_status_counts($1::date)", [parseAsOf(asOf)]),

    dayOverlap: async (asOf: string) => {
      const r = (await db.query<DayOverlap>("select * from m_day_overlap($1::date)", [parseAsOf(asOf)]))[0];
      return { ...r, day1: day(r.day1), day2: day(r.day2) };
    },

    engagementLift: (asOf: string, eventType: string) => {
      if (!(ENGAGEMENT_EVENTS as readonly string[]).includes(eventType)) throw new Error(`Unknown event_type ${eventType}`);
      return db.query<LiftRow>("select * from m_engagement_lift($1::date, $2)", [parseAsOf(asOf), eventType]);
    },

    trend: async (asOf: string, metric: TrendMetric, grain: "day" | "week" = "week", campaignId?: string | null) => {
      if (!TREND_METRICS.includes(metric)) throw new Error(`Unknown metric ${metric}`);
      if (grain !== "day" && grain !== "week") throw new Error(`grain must be day or week`);
      const rows = await db.query<TrendPoint>("select * from m_trend($1::date, $2, $3, $4)",
        [parseAsOf(asOf), metric, grain, campaign(campaignId)]);
      return rows.map((r) => ({ ...r, period_start: day(r.period_start), period_end: day(r.period_end) }));
    },
  };
}

export type Metrics = ReturnType<typeof metrics>;
