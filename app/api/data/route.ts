import { getDb } from "@/lib/db";
import { addCheckin, getSpendDay, lookupRegistration, setSpend, setStatus } from "@/lib/data-edits";

const bad = (e: unknown) => Response.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });

// Lookups for the edit forms.
export async function GET(req: Request) {
  try {
    const p = new URL(req.url).searchParams;
    const db = await getDb();
    if (p.get("what") === "spend") return Response.json(await getSpendDay(db, p.get("campaign_id"), p.get("date")));
    if (p.get("what") === "registration") return Response.json(await lookupRegistration(db, p.get("registration_id")));
    throw new Error("Unknown lookup");
  } catch (e) { return bad(e); }
}

// Record edits. Each action validates its own input in lib/data-edits.ts.
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const db = await getDb();
    if (body.action === "set_spend") return Response.json(await setSpend(db, body));
    if (body.action === "add_checkin") return Response.json(await addCheckin(db, body), { status: 201 });
    if (body.action === "set_status") return Response.json(await setStatus(db, body), { status: 201 });
    throw new Error("Unknown action");
  } catch (e) { return bad(e); }
}
