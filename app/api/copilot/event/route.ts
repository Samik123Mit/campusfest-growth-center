import { getDb } from "@/lib/db";

// Records what the user did with a draft (confirmed / cancelled) so follow-up questions know.
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { conversationId?: unknown; text?: unknown };
  if (typeof b.conversationId !== "string" || !/^[a-zA-Z0-9-]{8,64}$/.test(b.conversationId) || typeof b.text !== "string" || b.text.length > 500) {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  const content = { gemini: { role: "user", parts: [{ text: `[App event, not typed by the user] ${b.text}` }] } };
  const db = await getDb();
  await db.query("insert into chat_messages (conversation_id, role, content) values ($1, 'user', $2::jsonb)", [b.conversationId, JSON.stringify(content)]);
  await db.query("insert into chat_messages (conversation_id, role, content) values ($1, 'model', $2::jsonb)",
    [b.conversationId, JSON.stringify({ gemini: { role: "model", parts: [{ text: "Noted." }] } })]);
  return Response.json({ ok: true });
}
