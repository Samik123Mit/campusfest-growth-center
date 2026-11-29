import { getDb } from "@/lib/db";
import { planStore, validatePlan } from "@/lib/plans";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json(await planStore(await getDb()).update(id, validatePlan(await req.json(), true)));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });
  }
}
