import "server-only";
import { GoogleGenAI } from "@google/genai";

const MODEL = "gemini-3.8-flash";
const TIMEOUT_MS = 30_000;
const MAX_OUTPUT_TOKENS = 2048; // los tokens de razonamiento también cuentan

export class AIError extends Error {
  constructor(code, cause) {
    super(`AI error: ${code}`, { cause });
    this.name = "AIError";
    this.code = code; // "config" | "rate_limit" | "blocked" | "unavailable"
  }
}

function toStep({ role, content }) {
  return {
    type: role === "assistant" ? "model_output" : "user_input",
    content: [{ type: "text", text: content }],
  };
}

// El SDK no siempre copia el mensaje de Google a error.message; está en error.body.
function getDetail(error) {
  const body = typeof error?.body === "string" ? error.body : "";
  return body.match(/"message":\s*"([^"]+)"/)?.[1] ?? String(error?.message ?? error);
}

function classify(status, detail) {
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "config";
  if (status === 400 && /api[ _-]?key/i.test(detail)) return "config";
  return "unavailable";
}

export async function generateReply({ system, messages }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new AIError("config", new Error("falta GEMINI_API_KEY"));

  let interaction;
  try {
    const ai = new GoogleGenAI({ apiKey });
    interaction = await ai.interactions.create(
      {
        model: MODEL,
        system_instruction: system,
        input: messages.map(toStep),
        store: false,
        generation_config: {
          max_output_tokens: MAX_OUTPUT_TOKENS,
          thinking_level: "low",
        },
      },
      {
        // La señal fija el plazo total, incluidos los reintentos.
        signal: AbortSignal.timeout(TIMEOUT_MS),
        timeout_ms: TIMEOUT_MS,
        retries: { strategy: "attempt-count-backoff", maxRetries: 1 },
      },
    );
  } catch (error) {
    const detail = getDetail(error);
    throw new AIError(classify(error?.status, detail), new Error(detail, { cause: error }));
  }

  const text = interaction.output_text?.trim();
  if (text) return text; // si llegó truncada ("incomplete") pero con texto, se devuelve

  const reasons = [
    ...(interaction.errors ?? []).map((e) => `${e.code} ${e.message}`),
    ...(interaction.steps ?? []).map((s) => s.error?.message),
  ].join(" ");
  const blocked = /safety|block|prohibited|recitation/i.test(reasons);
  throw new AIError(blocked ? "blocked" : "unavailable", new Error(`status ${interaction.status}`));
}
