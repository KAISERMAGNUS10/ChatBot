"use client";

import { useEffect, useRef, useState } from "react";

const MAX_LENGTH = 2000;
const COUNTER_FROM = 1600;
const EXAMPLES = [
  "¿Qué puedes hacer por mí?",
  "Explícame qué es una API con un ejemplo sencillo",
  "Dame ideas para organizar mi semana",
];

const GENERIC_ERROR = "No se pudo obtener la respuesta. Inténtalo de nuevo.";

async function requestReply({ message, conversationId }) {
  let res;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, conversationId }),
    });
  } catch {
    throw new Error(GENERIC_ERROR);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || typeof data?.reply !== "string") {
    throw new Error(typeof data?.error === "string" ? data.error : GENERIC_ERROR);
  }
  return data;
}

export default function Home() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [conversationId, setConversationId] = useState(null);

  const loadingRef = useRef(false); // evita envíos dobles antes de que React re-renderice
  const runRef = useRef(0); // identifica la conversación actual para ignorar respuestas viejas
  const lastMessageRef = useRef("");
  const idRef = useRef(0);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, loading, error]);

  async function ask(text) {
    const run = runRef.current;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const result = await requestReply({ message: text, conversationId });
      if (run !== runRef.current) return;
      setConversationId(result.conversationId);
      setMessages((prev) => [
        ...prev,
        { id: ++idRef.current, role: "assistant", content: result.reply },
      ]);
    } catch (e) {
      if (run !== runRef.current) return;
      setError(e.message);
    } finally {
      if (run === runRef.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }

  function send(raw) {
    const text = raw.trim();
    if (!text || loadingRef.current) return;
    lastMessageRef.current = text;
    setMessages((prev) => [
      ...prev,
      { id: ++idRef.current, role: "user", content: text },
    ]);
    setInput("");
    ask(text);
  }

  function retry() {
    if (loadingRef.current || !lastMessageRef.current) return;
    ask(lastMessageRef.current);
  }

  function newConversation() {
    runRef.current += 1;
    loadingRef.current = false;
    lastMessageRef.current = "";
    setMessages([]);
    setInput("");
    setLoading(false);
    setError(null);
    setConversationId(null);
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      send(input);
    }
  }

  const canSend = input.trim().length > 0 && !loading;
  const focus =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 dark:focus-visible:outline-indigo-300";

  return (
    <div className="mx-auto flex h-dvh w-full max-w-2xl flex-col overflow-x-hidden">
      <header className="flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold">Chatbot</h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Beta · las respuestas pueden contener errores
          </p>
        </div>
        <button
          type="button"
          onClick={newConversation}
          className={`shrink-0 rounded-lg border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800 ${focus}`}
        >
          Nueva conversación
        </button>
      </header>

      <div
        role="log"
        aria-live="polite"
        aria-label="Conversación"
        className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4"
      >
        {messages.length === 0 && !loading && (
          <div className="my-auto text-center">
            <p className="text-xl font-semibold">¡Hola! ¿En qué te puedo ayudar?</p>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Escribe un mensaje o prueba con una de estas preguntas:
            </p>
            <div className="mt-4 flex flex-col items-stretch gap-2">
              {EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => send(example)}
                  className={`rounded-lg border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800 ${focus}`}
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-sm [overflow-wrap:anywhere] ${
                m.role === "user"
                  ? "bg-indigo-700 text-white"
                  : "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
              }`}
            >
              <span className="sr-only">
                {m.role === "user" ? "Tú: " : "Asistente: "}
              </span>
              {m.content}
            </div>
          </div>
        ))}

        {loading && (
          <p className="text-sm italic text-zinc-600 dark:text-zinc-400">Escribiendo…</p>
        )}

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={retry}
              className={`rounded-md border border-red-800 px-3 py-1 font-medium hover:bg-red-100 dark:border-red-200 dark:hover:bg-red-900 ${focus}`}
            >
              Reintentar
            </button>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="border-t border-zinc-200 px-4 py-3 dark:border-zinc-800"
      >
        <label htmlFor="message" className="sr-only">
          Escribe tu mensaje
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id="message"
            rows={2}
            maxLength={MAX_LENGTH}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Escribe tu mensaje…"
            className={`max-h-40 min-w-0 flex-1 resize-none rounded-lg border border-zinc-400 bg-transparent px-3 py-2 text-sm placeholder:text-zinc-600 dark:border-zinc-600 dark:placeholder:text-zinc-400 ${focus}`}
          />
          <button
            type="submit"
            disabled={!canSend}
            className={`shrink-0 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-600 dark:disabled:bg-zinc-700 dark:disabled:text-zinc-300 ${focus}`}
          >
            Enviar
          </button>
        </div>
        {input.length >= COUNTER_FROM && (
          <p className="mt-1 text-right text-xs text-zinc-600 dark:text-zinc-400">
            {input.length}/{MAX_LENGTH}
          </p>
        )}
        <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
          No compartas datos personales o confidenciales. Las conversaciones se guardan y se
          procesan con un servicio de IA externo, que puede usarlas para mejorar.
        </p>
      </form>
    </div>
  );
}
