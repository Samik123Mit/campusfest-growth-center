// Saved Planner scenarios. Inputs only; projections are always recomputed with lib/model.ts.
import type { Db } from "./db";

export type Scenario = {
  id: string; name: string; budgets: Record<string, number>; elasticity: number; lift: number;
  walk_ins: number; extras: Record<string, number>; preset: boolean;
};

export function validateScenario(body: unknown): Omit<Scenario, "id" | "preset"> {
  if (typeof body !== "object" || body === null) throw new Error("Expected a JSON object");
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name || name.length > 60) throw new Error("Give the scenario a name (up to 60 characters)");
  const num = (v: unknown, f: string, lo: number, hi: number) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${f} must be between ${lo} and ${hi}`);
    return n;
  };
  const map = (v: unknown, f: string, keyRe: RegExp, max: number) => {
    if (typeof v !== "object" || v === null) throw new Error(`${f} must be an object`);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => {
      if (!keyRe.test(k)) throw new Error(`Bad ${f} key ${k}`);
      const n = num(x, `${f}.${k}`, 0, max);
      if (!Number.isInteger(n)) throw new Error(`${f}.${k} must be a whole number`);
      return [k, n];
    }));
  };
  return {
    name,
    budgets: map(b.budgets, "budgets", /^[A-Z]\d{2}$/, 10_000_000),
    elasticity: num(b.elasticity, "elasticity", 0, 1.5),
    lift: num(b.lift, "lift", -0.5, 0.5),
    walk_ins: (() => { const n = num(b.walk_ins, "walk-ins", 0, 10000); if (!Number.isInteger(n)) throw new Error("walk-ins must be whole"); return n; })(),
    extras: map(b.extras ?? {}, "extras", /^.{1,80}$/, 100000),
  };
}

const COLS = "id, name, budgets, elasticity::float8 elasticity, lift::float8 lift, walk_ins, extras, preset";

export function scenarioStore(db: Db) {
  return {
    list: () => db.query<Scenario>(`select ${COLS} from scenarios order by preset desc, created_at`),
    get: async (name: string) => (await db.query<Scenario>(`select ${COLS} from scenarios where lower(name) = lower($1)`, [name]))[0] ?? null,
    save: async (s: Omit<Scenario, "id" | "preset">) => {
      const [row] = await db.query<Scenario>(
        `insert into scenarios (name, budgets, elasticity, lift, walk_ins, extras) values ($1, $2::jsonb, $3, $4, $5, $6::jsonb)
         on conflict (name) do update set budgets = excluded.budgets, elasticity = excluded.elasticity, lift = excluded.lift,
           walk_ins = excluded.walk_ins, extras = excluded.extras where not scenarios.preset
         returning ${COLS}`,
        [s.name, JSON.stringify(s.budgets), s.elasticity, s.lift, s.walk_ins, JSON.stringify(s.extras)]);
      if (!row) throw new Error(`“${s.name}” is a preset and cannot be overwritten; pick another name`);
      return row;
    },
    remove: async (id: string) => {
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Bad id");
      await db.query("delete from scenarios where id = $1 and not preset", [id]);
    },
  };
}
