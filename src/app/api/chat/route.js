import { generateReply, AIError } from "@/lib/ai";
import { buildSystemPrompt } from "@/lib/system-prompt";
import { INSTITUTIONS } from "@/lib/institutions";
import { StoreError, checkRateLimit, getHistory, saveExchange } from "@/lib/store";

// Peor caso: límite 4 s + historial 4 s + IA (3 × 8 s) + guardado 4 s = 36 s
export const maxDuration = 40;

const MAX_MESSAGE_LENGTH = 2000;
const MAX_BODY_BYTES = 16 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const AI_ERRORS = {
  rate_limit: [429, "Hay demasiadas solicitudes en este momento. Espera un momento e inténtalo de nuevo."],
  blocked: [422, "No puedo responder a ese mensaje. Prueba a reformularlo."],
  config: [503, "El servicio no está disponible por ahora. Inténtalo más tarde."],
  unavailable: [503, "No se pudo obtener la respuesta. Inténtalo de nuevo."],
};

function fail(status, error, headers) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

// En Vercel la cabecera la fija la plataforma; fuera de Vercel el cliente puede inventar cualquiera.
function getClientIp(request) {
  if (!process.env.VERCEL) return "local";
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return request.headers.get("x-real-ip") || forwarded || "unknown";
}

// Lee el cuerpo con tope real de bytes, sin fiarse del Content-Length.
async function readBody(request) {
  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_BODY_BYTES) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function POST(request) {
  try {
    const type = request.headers.get("content-type") ?? "";
    if (!/^application\/json\s*(;|$)/i.test(type)) {
      return fail(415, "Formato de solicitud no admitido.");
    }

    const raw = await readBody(request);
    if (raw === null) return fail(413, "El mensaje es demasiado grande.");

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return fail(400, "La solicitud no es válida.");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return fail(400, "La solicitud no es válida.");
    }

    const { message, conversationId, institution } = body;
    if (typeof message !== "string" || !message.trim()) {
      return fail(400, "Escribe un mensaje.");
    }
    if (message.trim().length > MAX_MESSAGE_LENGTH) {
      return fail(400, `El mensaje no puede superar los ${MAX_MESSAGE_LENGTH} caracteres.`);
    }
    if (conversationId != null && (typeof conversationId !== "string" || !UUID_RE.test(conversationId))) {
      return fail(400, "La solicitud no es válida.");
    }
    // Institución opcional: null/ausente o uno de los ids de la lista (comparación estricta).
    if (institution != null && !INSTITUTIONS.some((item) => item.id === institution)) {
      return fail(400, "La solicitud no es válida.");
    }
    const id = conversationId ?? crypto.randomUUID();

    const limit = await checkRateLimit(getClientIp(request));
    if (limit === "minute") {
      return fail(429, "Has enviado demasiados mensajes seguidos. Espera un minuto e inténtalo de nuevo.", {
        "Retry-After": "60",
      });
    }
    if (limit === "day") {
      return fail(429, "Has alcanzado el límite diario de mensajes. Vuelve a intentarlo más tarde.");
    }

    // El historial sale siempre de la base de datos, nunca del cliente.
    const history = conversationId ? await getHistory(id) : [];
    const text = message.trim();
    const reply = await generateReply({
      system: buildSystemPrompt(institution ?? null),
      messages: [...history, { role: "user", content: text }],
    });

    try {
      await saveExchange(id, text, reply);
    } catch (error) {
      console.error(`[api/chat] no se pudo guardar la conversación (${error.code}): ${error.message}`);
    }

    return Response.json(
      { reply, conversationId: id },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AIError) {
      console.error(`[api/chat] AIError ${error.code}: ${String(error.cause?.message ?? error.message).slice(0, 300)}`);
      const [status, message] = AI_ERRORS[error.code] ?? AI_ERRORS.unavailable;
      return fail(status, message);
    }
    if (error instanceof StoreError) {
      console.error(`[api/chat] StoreError ${error.code}: ${error.message}`);
      return fail(503, "El servicio no está disponible por ahora. Inténtalo más tarde.");
    }
    console.error(`[api/chat] error inesperado: ${error?.message}`);
    return fail(500, "Ocurrió un error inesperado. Inténtalo de nuevo.");
  }
}
