// Record edits from the Data page. Every edit is validated here, written to the raw tables, and
// therefore flows through the same metric functions as everything else. reset_data() undoes all of it.
import type { Db } from "./db";
import type { Rule } from "./rules";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const req = (v: unknown, f: string) => {
  if (typeof v !== "string" || !v.trim()) throw new Error(`${f} is required`);
  return v.trim();
};

export async function sourceCounts(db: Db) {
  return db.query<{ table_name: string; label: string; raw: number; unique_rows: number; edited: number }>(`
    select 'daily_marketing' table_name, 'Daily marketing' label, (select count(*) from daily_marketing)::int raw,
           (select count(distinct activity_id) from daily_marketing)::int unique_rows,
           (select count(*) from (select * from daily_marketing except select * from orig.daily_marketing) x)::int edited
    union all select 'people', 'People', (select count(*) from people)::int, (select count(*) from people)::int,
           (select count(*) from (select * from people except select * from orig.people) x)::int
    union all select 'interactions', 'Interest and engagement', (select count(*) from interactions)::int, (select count(*) from interactions)::int,
           (select count(*) from (select * from interactions except select * from orig.interactions) x)::int
    union all select 'registrations', 'Registrations', (select count(*) from registrations)::int, (select count(*) from registrations)::int,
           (select count(*) from (select * from registrations except select * from orig.registrations) x)::int
    union all select 'registration_history', 'Registration history', (select count(*) from registration_history)::int,
           (select count(distinct history_id) from registration_history)::int,
           (select count(*) from (select * from registration_history except select * from orig.registration_history) x)::int
    union all select 'checkins', 'Check-ins', (select count(*) from checkins)::int, (select count(distinct event_id) from checkins)::int,
           (select count(*) from (select * from checkins except select * from orig.checkins) x)::int
    union all select 'campaigns', 'Campaigns', (select count(*) from campaigns)::int, (select count(*) from campaigns)::int, 0
    union all select 'targets', 'Targets', (select count(*) from targets)::int, (select count(*) from targets)::int, 0`);
}

export async function getSpendDay(db: Db, campaignId: unknown, date: unknown) {
  const c = req(campaignId, "campaign"), d = req(date, "date");
  if (!/^C\d{2}$/.test(c) || !ISO_DAY.test(d)) throw new Error("Pick a 2025 channel and a date");
  return (await db.query<{ activity_id: string; marketing_spend_inr: number; original: number | null }>(
    `select v.activity_id, v.marketing_spend_inr,
            (select o.marketing_spend_inr from orig.daily_marketing o where o.activity_id = v.activity_id limit 1) original
     from v_daily_marketing v where v.campaign_id = $1 and v.activity_date = $2::date`, [c, d]))[0] ?? null;
}

export async function setSpend(db: Db, body: Record<string, unknown>) {
  const id = req(body.activity_id, "activity_id");
  const v = Number(body.marketing_spend_inr);
  // Spend is whole INR net of credits, so negatives are allowed (credits), within a sane bound.
  if (!Number.isInteger(v) || Math.abs(v) > 10_000_000) throw new Error("Spend must be a whole number of rupees");
  const r = await db.query("update daily_marketing set marketing_spend_inr = $2 where activity_id = $1 returning activity_id", [id, v]);
  if (!r.length) throw new Error(`No marketing day ${id}`);
  return { activity_id: id, marketing_spend_inr: v };
}

export async function addCheckin(db: Db, body: Record<string, unknown>) {
  const person = req(body.person_id, "person_id");
  const at = req(body.occurred_at, "time");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) throw new Error("time must look like 2025-04-12T11:30");
  const result = body.result ?? "admitted", verification = body.verification ?? "verified";
  if (!["admitted", "denied", "pending"].includes(result as string)) throw new Error("result must be admitted, denied or pending");
  if (!["verified", "unverified"].includes(verification as string)) throw new Error("verification must be verified or unverified");
  const [p] = await db.query<{ person_name: string }>("select person_name from people where person_id = $1", [person]);
  if (!p) throw new Error(`No person ${person}`);
  const regId = typeof body.registration_id === "string" && body.registration_id.trim() ? body.registration_id.trim() : null;
  let reg: { campaign_id: string; campaign_name: string; owner_name: string; owner_id: string } | undefined;
  if (regId) {
    [reg] = await db.query("select campaign_id, campaign_name, owner_name, owner_id from registrations where registration_id = $1 and person_id = $2", [regId, person]);
    if (!reg) throw new Error(`Registration ${regId} does not belong to ${person}`);
  }
  const [row] = await db.query<{ event_id: string }>(
    `insert into checkins (event_id, person_id, person_name, registration_id, campaign_id, campaign_name, owner_name, owner_id, occurred_at, result, verification, source)
     values ('CHK-M' || lpad((select count(*) + 1 from checkins where event_id like 'CHK-M%')::text, 4, '0'),
             $1, $2, $3, $4, $5, $6, $7, ($8::timestamp at time zone 'Asia/Kolkata'), $9, $10, 'manual edit')
     returning event_id`,
    [person, p.person_name, regId, reg?.campaign_id ?? null, reg?.campaign_name ?? null, reg?.owner_name ?? null, reg?.owner_id ?? null,
     at, result, verification]);
  return row;
}

export async function setStatus(db: Db, body: Record<string, unknown>) {
  const regId = req(body.registration_id, "registration_id");
  const status = req(body.status, "status");
  if (!["interested", "confirmed", "cancelled", "waitlisted"].includes(status)) throw new Error("status must be interested, confirmed, cancelled or waitlisted");
  const at = req(body.effective_at, "effective time");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) throw new Error("effective time must look like 2025-04-01T18:00");
  const [r] = await db.query("select 1 from registrations where registration_id = $1", [regId]);
  if (!r) throw new Error(`No registration ${regId}`);
  // A new status version, never an overwrite: latest effective_at wins in the metrics.
  const [row] = await db.query<{ history_id: string }>(
    `insert into registration_history (history_id, registration_id, person_id, person_name, campaign_id, campaign_name, owner_name, owner_id, effective_at, status)
     select 'RH-M' || lpad((select count(*) + 1 from registration_history where history_id like 'RH-M%')::text, 5, '0'),
            registration_id, person_id, person_name, campaign_id, campaign_name, owner_name, owner_id,
            ($2::timestamp at time zone 'Asia/Kolkata'), $3
     from registrations where registration_id = $1 returning history_id`, [regId, at, status]);
  return row;
}

export async function lookupRegistration(db: Db, id: unknown) {
  const regId = req(id, "registration_id");
  return (await db.query(
    `select r.registration_id, r.person_id, r.person_name, r.campaign_name,
            (select status from v_reg_history h where h.registration_id = r.registration_id order by effective_at desc, history_id desc limit 1) latest_status
     from registrations r where r.registration_id = $1`, [regId]))[0] ?? null;
}

// Rule edits: only numeric values of keys the rule already has. Structure stays fixed.
export async function updateRule(db: Db, id: string, params: unknown) {
  const [rule] = await db.query<Rule>("select * from rules where id = $1", [id]);
  if (!rule) throw new Error(`No rule ${id}`);
  if (typeof params !== "object" || params === null) throw new Error("params must be an object");
  const next = { ...rule.params };
  for (const [k, v] of Object.entries(params)) {
    if (!(k in rule.params)) throw new Error(`Unknown setting ${k} for ${rule.name}`);
    const old = rule.params[k];
    if (typeof old === "number" || old === null) {
      if (v === null || v === "") { if (old === null) continue; throw new Error(`${k} needs a number`); }
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) throw new Error(`${k} must be a number, 0 or more`);
      next[k] = n;
    } else if (typeof old === "boolean" && typeof v === "boolean") next[k] = v;
    else throw new Error(`${k} cannot be edited here`);
  }
  const [row] = await db.query<Rule>("update rules set params = $2::jsonb where id = $1 returning *", [id, JSON.stringify(next)]);
  return row;
}
