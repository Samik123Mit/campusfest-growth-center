import { getDb } from "@/lib/db";
import { scenarioStore } from "@/lib/scenarios";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await scenarioStore(await getDb()).remove((await params).id);
    return new Response(null, { status: 204 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });
  }
}
