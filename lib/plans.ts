// 2026 campaign and bet plans: validation and storage. Planner budgets read from here.
import type { Db } from "./db";
import { PLAN_COLS, type Plan } from "./campaigns";

export const PLAN_STATUSES = ["planned", "active", "paused", "stopped", "done"] as const;
type PlanInput = Partial<Omit<Plan, "campaign_id" | "kind">> & { kind?: "bet" };

const date = (v: unknown, f: string) => {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new Error(`${f} must look like 2026-02-01`);
  return v;
};
const str = (v: unknown, f: string, max: number) => {
  if (v == null || v === "") return null;
  if (typeof v !== "string") throw new Error(`${f} must be text`);
  if (v.trim().length > max) throw new Error(`${f} is too long (max ${max})`);
  return v.trim() || null;
};

export function validatePlan(body: unknown, partial: boolean): PlanInput {
  if (typeof body !== "object" || body === null) throw new Error("Expected a JSON object");
  const b = body as Record<string, unknown>;
  const out: PlanInput = {};
  if (!partial || "name" in b) {
    const n = str(b.name, "name", 120);
    if (!n) throw new Error("name is required");
    out.name = n;
  }
  if ("owner_name" in b) out.owner_name = str(b.owner_name, "owner", 80);
  if ("notes" in b) out.notes = str(b.notes, "notes", 500);
  if ("metric_label" in b) out.metric_label = str(b.metric_label, "metric", 120);
  if ("budget_2026_inr" in b) {
    const v = Number(b.budget_2026_inr);
    if (!Number.isInteger(v) || v < 0 || v > 10_000_000) throw new Error("budget must be a whole number of rupees, 0 or more");
    out.budget_2026_inr = v;
  }
  if ("metric_value" in b) {
    if (b.metric_value === null || b.metric_value === "") out.metric_value = null;
    else {
      const v = Number(b.metric_value);
      if (!Number.isFinite(v)) throw new Error("metric value must be a number");
      out.metric_value = v;
    }
  }
  if ("planned_start" in b) out.planned_start = date(b.planned_start, "start date");
  if ("planned_end" in b) out.planned_end = date(b.planned_end, "end date");
  if (out.planned_start && out.planned_end && out.planned_end < out.planned_start) throw new Error("end date must be on or after the start date");
  if ("status" in b) {
    if (!PLAN_STATUSES.includes(b.status as (typeof PLAN_STATUSES)[number])) throw new Error(`status must be one of ${PLAN_STATUSES.join(", ")}`);
    out.status = b.status as string;
  }
  return out;
}

const FIELDS = ["name", "owner_name", "budget_2026_inr", "planned_start", "planned_end", "status", "metric_label", "metric_value", "notes"] as const;

export function planStore(db: Db) {
  return {
    list: () => db.query<Plan>(`select ${PLAN_COLS} from campaign_plans order by kind desc, campaign_id`),
    // New campaigns are bets with the next free B-id.
    create: async (p: PlanInput) => {
      const [{ id }] = await db.query<{ id: string }>(
        "select 'B' || lpad((coalesce(max(substr(campaign_id, 2)::int), 0) + 1)::text, 2, '0') id from campaign_plans where campaign_id like 'B%'");
      const [row] = await db.query<Plan>(
        `insert into campaign_plans (campaign_id, name, kind, owner_name, budget_2026_inr, planned_start, planned_end, status, metric_label, metric_value, notes)
         values ($1, $2, 'bet', $3, coalesce($4, 0), $5, $6, coalesce($7, 'planned'), $8, $9, $10) returning ${PLAN_COLS}`,
        [id, p.name, p.owner_name ?? null, p.budget_2026_inr ?? null, p.planned_start ?? null, p.planned_end ?? null,
         p.status ?? null, p.metric_label ?? null, p.metric_value ?? null, p.notes ?? null]);
      return row;
    },
    update: async (id: string, p: PlanInput) => {
      if (!/^[A-Z]\d{2}$/.test(id)) throw new Error("Bad campaign id");
      const keys = FIELDS.filter((k) => k in p);
      if (!keys.length) throw new Error("Nothing to update");
      const [row] = await db.query<Plan>(
        `update campaign_plans set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where campaign_id = $1 returning ${PLAN_COLS}`,
        [id, ...keys.map((k) => p[k as keyof PlanInput] ?? null)]);
      if (!row) throw new Error(`No campaign ${id}`);
      return row;
    },
  };
}
