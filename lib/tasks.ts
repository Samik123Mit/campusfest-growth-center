// Task storage. All writes go through validateTask; the copilot can only draft, never call these directly.
import type { Db } from "./db";

export const STATUSES = ["todo", "in_progress", "done"] as const;
export const SOURCES = ["team", "alert", "copilot", "planner"] as const;

export type Task = {
  id: string; title: string; description: string | null; owner: string | null;
  due_date: string | null; campaign_id: string | null;
  status: (typeof STATUSES)[number]; source: (typeof SOURCES)[number];
  reason: string | null; created_at: string; updated_at: string;
};

export type TaskInput = Partial<Pick<Task, "title" | "description" | "owner" | "due_date" | "campaign_id" | "status" | "source" | "reason">>;

const text = (v: unknown, field: string, max: number) => {
  if (v == null || v === "") return null;
  if (typeof v !== "string") throw new Error(`${field} must be text`);
  const t = v.trim();
  if (t.length > max) throw new Error(`${field} is too long (max ${max} characters)`);
  return t || null;
};

// Throws a readable message on bad input. `partial` allows updates that omit fields.
export function validateTask(body: unknown, partial = false): TaskInput {
  if (typeof body !== "object" || body === null) throw new Error("Expected a JSON object");
  const b = body as Record<string, unknown>;
  const out: TaskInput = {};
  if (!partial || "title" in b) {
    const title = text(b.title, "title", 200);
    if (!title) throw new Error("title is required");
    out.title = title;
  }
  if ("description" in b) out.description = text(b.description, "description", 2000);
  if ("owner" in b) out.owner = text(b.owner, "owner", 80);
  if ("reason" in b) out.reason = text(b.reason, "reason", 1000);
  if ("due_date" in b) {
    const d = text(b.due_date, "due_date", 10);
    if (d && (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)))) throw new Error("due_date must look like 2025-04-25");
    out.due_date = d;
  }
  if ("campaign_id" in b) {
    const c = text(b.campaign_id, "campaign_id", 3);
    if (c && !/^[A-Z]\d{2}$/.test(c)) throw new Error("campaign_id must look like C02 or B01");
    out.campaign_id = c;
  }
  if ("status" in b) {
    if (!STATUSES.includes(b.status as Task["status"])) throw new Error(`status must be one of ${STATUSES.join(", ")}`);
    out.status = b.status as Task["status"];
  }
  if ("source" in b) {
    if (!SOURCES.includes(b.source as Task["source"])) throw new Error(`source must be one of ${SOURCES.join(", ")}`);
    out.source = b.source as Task["source"];
  }
  return out;
}

const COLS = "id, title, description, owner, to_char(due_date, 'YYYY-MM-DD') due_date, campaign_id, status, source, reason, created_at, updated_at";

export function taskStore(db: Db) {
  async function campaignExists(id: string | null | undefined) {
    if (!id) return true;
    const r = await db.query("select 1 from campaigns where campaign_id = $1 union select 1 from campaign_plans where campaign_id = $1", [id]);
    return r.length > 0;
  }

  return {
    list: (f: { status?: string; campaign_id?: string; owner?: string } = {}) =>
      db.query<Task>(
        `select ${COLS} from tasks
         where ($1::text is null or status = $1) and ($2::text is null or campaign_id = $2)
           and ($3::text is null or owner ilike $3)
         order by due_date nulls last, created_at`,
        [f.status ?? null, f.campaign_id ?? null, f.owner ?? null]),

    create: async (input: TaskInput) => {
      if (!(await campaignExists(input.campaign_id))) throw new Error(`No campaign ${input.campaign_id}`);
      const [t] = await db.query<Task>(
        `insert into tasks (title, description, owner, due_date, campaign_id, status, source, reason)
         values ($1, $2, $3, $4, $5, coalesce($6, 'todo'), coalesce($7, 'team'), $8) returning ${COLS}`,
        [input.title, input.description ?? null, input.owner ?? null, input.due_date ?? null,
         input.campaign_id ?? null, input.status ?? null, input.source ?? null, input.reason ?? null]);
      return t;
    },

    update: async (id: string, input: TaskInput) => {
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Bad task id");
      if ("campaign_id" in input && !(await campaignExists(input.campaign_id))) throw new Error(`No campaign ${input.campaign_id}`);
      const keys = Object.keys(input) as (keyof TaskInput)[];
      if (!keys.length) throw new Error("Nothing to update");
      const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(", ");
      const [t] = await db.query<Task>(
        `update tasks set ${sets}, updated_at = now() where id = $1 returning ${COLS}`,
        [id, ...keys.map((k) => input[k] ?? null)]);
      if (!t) throw new Error("Task not found");
      return t;
    },

    remove: async (id: string) => {
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Bad task id");
      await db.query("delete from tasks where id = $1", [id]);
    },
  };
}

// Overdue relative to the as-of date (the app's "today"); done tasks are never overdue.
export function overdueDays(t: Pick<Task, "due_date" | "status">, asOf: string) {
  if (!t.due_date || t.status === "done" || t.due_date >= asOf) return 0;
  return Math.round((Date.parse(asOf) - Date.parse(t.due_date)) / 86_400_000);
}
