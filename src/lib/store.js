import "server-only";
import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { withDeadline } from "@/lib/deadline";

const PER_MINUTE = 8;
const PER_DAY = 60;
const HISTORY_LIMIT = 12;
const TIMEOUT_MS = 4_000; // plazo por llamada a Supabase

export class StoreError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = "StoreError";
    this.code = code; // "config" | "unavailable"
  }
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new StoreError("config", `falta ${name}`);
  return value;
}

function getClient() {
  const url = requireEnv("SUPABASE_URL");
  const key = requireEnv("SUPABASE_SECRET_KEY");
  try {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch (error) {
    throw new StoreError("config", "SUPABASE_URL no es válida", error);
  }
}

// supabase-js devuelve { error } en lugar de lanzar; aquí se unifica en StoreError.
async function run(query) {
  let result;
  try {
    result = await withDeadline(query, TIMEOUT_MS);
  } catch (error) {
    throw new StoreError("unavailable", `Supabase: ${error.message}`, error);
  }
  if (result.error) {
    const { error, status } = result;
    const code = status === 401 || status === 403 ? "config" : "unavailable";
    throw new StoreError(
      code,
      `Supabase ${status}: ${error.code ?? ""} ${error.message}`.slice(0, 200),
      error,
    );
  }
  return result.data;
}

export async function checkRateLimit(ip) {
  const salt = requireEnv("RATE_LIMIT_SALT");
  const ipHash = createHmac("sha256", salt).update(ip).digest("hex");
  const result = await run(
    getClient().rpc("check_rate_limit", {
      p_ip_hash: ipHash,
      p_per_minute: PER_MINUTE,
      p_per_day: PER_DAY,
    }),
  );
  if (result !== "ok" && result !== "minute" && result !== "day") {
    throw new StoreError("unavailable", "respuesta inesperada de check_rate_limit");
  }
  return result;
}

export async function getHistory(conversationId) {
  const rows = await run(
    getClient()
      .from("messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .order("id", { ascending: false })
      .limit(HISTORY_LIMIT),
  );
  return rows.reverse().map(({ role, content }) => ({ role, content }));
}

export async function saveExchange(conversationId, userText, assistantText) {
  await run(
    getClient().rpc("save_exchange", {
      p_conversation_id: conversationId,
      p_user: userText,
      p_assistant: assistantText,
    }),
  );
}
