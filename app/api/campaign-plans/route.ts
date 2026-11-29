import { getDb } from "@/lib/db";
import { planStore, validatePlan } from "@/lib/plans";

export async function GET() {
  return Response.json(await planStore(await getDb()).list());
}

export async function POST(req: Request) {
  try {
    return Response.json(await planStore(await getDb()).create(validatePlan(await req.json(), false)), { status: 201 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });
  }
}
