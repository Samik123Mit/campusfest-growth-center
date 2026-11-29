// Gemini client (server only). The API key never reaches the browser.
import { GoogleGenAI } from "@google/genai";
import { CopilotError, type Content, type Generate } from "./loop";
import { functionDeclarations } from "./tools";

const DEFAULT_MODEL = "gemini-3.8-flash";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const BUSY = /503|504|UNAVAILABLE|DEADLINE_EXCEEDED|overloaded|high demand|429|RESOURCE_EXHAUSTED|timed? ?out|abort|fetch failed/i;
const ATTEMPT_TIMEOUT_MS = 25_000;
// Models that just said "busy" are skipped for a while instead of being retried on every request.
const busyUntil = new Map<string, number>();
const BUSY_COOLDOWN_MS = 120_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function geminiGenerate(): Generate {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new CopilotError("The copilot is not configured: set GEMINI_API_KEY on the server. Everything else in the app works without it.");
  const ai = new GoogleGenAI({ apiKey });
  const primary = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const fallback = process.env.GEMINI_FALLBACK_MODEL || FALLBACK_MODEL;
  // Busy or rate-limited: retry with backoff, then try the fallback model once.

  return async (contents, system) => {
    const primaryBusy = (busyUntil.get(primary) ?? 0) > Date.now();
    const attempts = primaryBusy ? [fallback, fallback, primary] : [primary, fallback, primary, fallback];
    let last = "";
    for (let i = 0; i < attempts.length; i++) {
      const model = attempts[i];
      try {
        const t0 = Date.now();
        // Hard cap per attempt: a stuck connection must fail over, never hang the request.
        const r = await ai.models.generateContent({
          model, contents,
          config: { systemInstruction: system, tools: [{ functionDeclarations }], temperature: 0.1, httpOptions: { timeout: ATTEMPT_TIMEOUT_MS } },
        });
        if (process.env.NODE_ENV !== "production") console.log(`gemini ${model} ok in ${Date.now() - t0} ms`);
        const c = r.candidates?.[0]?.content;
        if (!c?.parts?.length) {
          const reason = r.candidates?.[0]?.finishReason ?? r.promptFeedback?.blockReason ?? "empty response";
          return { role: "model", parts: [{ text: `I couldn't produce an answer (${reason}). Please rephrase the question.` }] };
        }
        return { role: "model", parts: c.parts } as Content;
      } catch (e) {
        last = e instanceof Error ? e.message : String(e);
        const cause = (e as { cause?: { code?: string; message?: string } }).cause;
        console.error(`gemini ${model} attempt ${i + 1} failed: ${last.slice(0, 160)}${cause ? ` (cause: ${cause.code ?? ""} ${cause.message ?? ""})` : ""}`);
        if (BUSY.test(last)) busyUntil.set(model, Date.now() + BUSY_COOLDOWN_MS);
        if (BUSY.test(last) && i < attempts.length - 1) { await sleep(attempts[i + 1] === model ? 1000 * 2 ** i : 150); continue; }
        break;
      }
    }
    if (/429|RESOURCE_EXHAUSTED|quota/i.test(last) && !/50[34]/.test(last)) throw new CopilotError("The copilot hit the Gemini free-tier rate limit. Wait a minute and ask again.");
    if (BUSY.test(last)) throw new CopilotError("Gemini is busy right now (high demand). Try again in a moment; the rest of the app works.");
    if (/API key|401|403|PERMISSION_DENIED/i.test(last)) throw new CopilotError("Gemini rejected the API key. Check GEMINI_API_KEY on the server.");
    if (/404|no longer available|not found/i.test(last)) throw new CopilotError(`Gemini model "${primary}" is not available. Set GEMINI_MODEL to a current model (e.g. ${DEFAULT_MODEL}).`);
    throw new CopilotError(`The copilot request failed: ${last.slice(0, 200)}`);
  };
}
