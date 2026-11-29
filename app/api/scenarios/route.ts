import { getDb } from "@/lib/db";
import { scenarioStore, validateScenario } from "@/lib/scenarios";

export async function GET() {
  return Response.json(await scenarioStore(await getDb()).list());
}

export async function POST(req: Request) {
  try {
    return Response.json(await scenarioStore(await getDb()).save(validateScenario(await req.json())), { status: 201 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });
  }
}
