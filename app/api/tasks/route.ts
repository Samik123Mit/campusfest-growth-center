import { getDb } from "@/lib/db";
import { taskStore, validateTask } from "@/lib/tasks";

const bad = (e: unknown) => Response.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const store = taskStore(await getDb());
  return Response.json(await store.list({
    status: p.get("status") ?? undefined, campaign_id: p.get("campaign_id") ?? undefined, owner: p.get("owner") ?? undefined,
  }));
}

// The only way a task is written. The copilot's propose_task returns a draft; the UI calls this on Confirm.
export async function POST(req: Request) {
  try {
    const input = validateTask(await req.json());
    return Response.json(await taskStore(await getDb()).create(input), { status: 201 });
  } catch (e) {
    return bad(e);
  }
}
