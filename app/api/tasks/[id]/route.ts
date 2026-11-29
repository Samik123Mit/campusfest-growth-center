import { getDb } from "@/lib/db";
import { taskStore, validateTask } from "@/lib/tasks";

const bad = (e: unknown) => Response.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json(await taskStore(await getDb()).update(id, validateTask(await req.json(), true)));
  } catch (e) {
    return bad(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await taskStore(await getDb()).remove(id);
    return new Response(null, { status: 204 });
  } catch (e) {
    return bad(e);
  }
}
