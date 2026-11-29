import { getDb } from "@/lib/db";
import { updateRule } from "@/lib/data-edits";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = (await req.json()) as { params?: unknown };
    return Response.json(await updateRule(await getDb(), id, body.params));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });
  }
}
