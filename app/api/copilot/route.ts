import { resolveAsOf } from "@/lib/as-of";
import { geminiGenerate } from "@/lib/copilot/gemini";
import { CopilotError, loadTranscript, runCopilot } from "@/lib/copilot/loop";
import { getDb } from "@/lib/db";

export const maxDuration = 60;
const CONV = /^[a-zA-Z0-9-]{8,64}$/;

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("conversation") ?? "";
  if (!CONV.test(id)) return Response.json({ error: "Bad conversation id" }, { status: 400 });
  return Response.json(await loadTranscript(await getDb(), id));
}

export async function POST(req: Request) {
  try {
    const b = (await req.json()) as { conversationId?: unknown; message?: unknown; asOf?: unknown };
    if (typeof b.conversationId !== "string" || !CONV.test(b.conversationId)) throw new CopilotError("Bad conversation id");
    if (typeof b.message !== "string" || !b.message.trim()) throw new CopilotError("Ask a question first.");
    if (b.message.length > 2000) throw new CopilotError("Please keep questions under 2,000 characters.");
    const reply = await runCopilot({
      db: await getDb(), generate: geminiGenerate(), conversationId: b.conversationId,
      message: b.message.trim(), asOf: resolveAsOf(typeof b.asOf === "string" ? b.asOf : undefined),
    });
    return Response.json(reply);
  } catch (e) {
    if (e instanceof CopilotError) return Response.json({ error: e.message }, { status: 400 });
    console.error("copilot failed", e);
    return Response.json({ error: "The copilot failed unexpectedly. The rest of the app still works." }, { status: 500 });
  }
}
