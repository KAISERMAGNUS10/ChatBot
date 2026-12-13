import "server-only";
import { GoogleGenAI } from "@google/genai";

// Orden de preferencia; cada intento tiene su propio plazo.
const MODELS = [
  { name: "gemini-3.6-flash", timeoutMs: 8_000 },
  { name: "gemini-3.5-flash-lite", timeoutMs: 12_000 },
]; // peor caso: ~20 s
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

// ¿Merece la pena probar con el modelo de respaldo?
// Sí: plazo agotado o error de red (sin status), 5xx, 429 y 404 (modelo retirado).
// No: clave rechazada y demás 4xx; fallarían igual con otro modelo.
function canFallback(status, code) {
  if (code === "config") return false;
  return status == null || status >= 500 || status === 429 || status === 404;
}

// Plazo garantizado. No usamos AbortSignal.timeout: pasar `signal` anula el timeout_ms
// del SDK y la señal puede perderse por recolección de basura, dejando la petición colgada.
// timeout_ms solo cubre hasta las cabeceras; este temporizador cubre también el cuerpo.
function withDeadline(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`plazo de ${ms} ms agotado`)), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

// Un intento con un modelo. Lanza { error: AIError, fallback: boolean }.
async function tryModel({ name, timeoutMs }, apiKey, system, messages) {
  let interaction;
  try {
    const ai = new GoogleGenAI({ apiKey });
    const request = ai.interactions.create(
      {
        model: name,
        system_instruction: system,
        input: messages.map(toStep),
        store: false,
        generation_config: {
          max_output_tokens: MAX_OUTPUT_TOKENS,
          thinking_level: "low",
        },
      },
      {
        timeout_ms: timeoutMs,
        retries: { strategy: "none" }, // el reintento lo hace el modelo de respaldo
      },
    );
    interaction = await withDeadline(request, timeoutMs);
  } catch (error) {
    const detail = getDetail(error);
    const code = classify(error?.status, detail);
    throw {
      error: new AIError(code, new Error(detail, { cause: error })),
      fallback: canFallback(error?.status, code),
      detail: `${error?.status ?? "sin respuesta"} ${detail}`.slice(0, 200),
    };
  }

  const text = interaction.output_text?.trim();
  if (text) return text; // si llegó truncada ("incomplete") pero con texto, se devuelve

  const reasons = [
    ...(interaction.errors ?? []).map((e) => `${e.code} ${e.message}`),
    ...(interaction.steps ?? []).map((s) => s.error?.message),
  ].join(" ");
  const blocked = /safety|block|prohibited|recitation/i.test(reasons);
  throw {
    error: new AIError(blocked ? "blocked" : "unavailable", new Error(`status ${interaction.status}`)),
    fallback: !blocked, // respuesta vacía sin bloqueo: se prueba el respaldo
    detail: `respuesta vacía, status ${interaction.status}`,
  };
}

export async function generateReply({ system, messages }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new AIError("config", new Error("falta GEMINI_API_KEY"));

  let rateLimited = null;
  let last;
  for (const [i, model] of MODELS.entries()) {
    const started = Date.now();
    try {
      return await tryModel(model, apiKey, system, messages);
    } catch (failure) {
      if (!failure.error) throw failure;
      last = failure.error;
      if (last.code === "rate_limit") rateLimited = last;
      // "rate_limit" es el mensaje más útil para el usuario, así que prevalece.
      if (!failure.fallback) throw rateLimited ?? last;
      if (i < MODELS.length - 1) {
        console.warn(
          `[ai] ${model.name} falló (${last.code}: ${failure.detail}) tras ${Date.now() - started} ms; se usa el respaldo`,
        );
      }
    }
  }
  throw rateLimited ?? last;
}
