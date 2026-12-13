"use client";

import { useEffect, useRef, useState } from "react";
import Logo from "@/components/Logo";
import { DEFAULT_EXAMPLES, INSTITUTIONS } from "@/lib/institutions";

const MAX_LENGTH = 2000;
const COUNTER_FROM = 1600;
const SLOW_AFTER_MS = 6000; // tras este tiempo sin respuesta se avisa al usuario
const COPY_FEEDBACK_MS = 2000;

const GENERIC_ERROR = "No se pudo obtener la respuesta. Inténtalo de nuevo.";

async function requestReply({ message, conversationId, institution }) {
  let res;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, conversationId, institution }),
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

// Avatar decorativo del asistente (el texto "Asistente:" ya lo lee el lector de pantalla).
function Avatar() {
  const symbol = { src: "/marcas/simbolo.png", width: 103, height: 106 };
  return (
    <span
      aria-hidden="true"
      className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[12px_3px_12px_3px] bg-tint text-deep"
    >
      <Logo {...symbol} align="center" className="h-5" />
    </span>
  );
}

// Botón "Copiar": muestra el resultado 2 s y no lanza errores si el portapapeles no está disponible.
function CopyButton({ text, className }) {
  const [status, setStatus] = useState("idle"); // idle | copied | failed
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  async function copy() {
    let next = "copied";
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      next = "failed"; // sin permiso, sin HTTPS o API inexistente
    }
    setStatus(next);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setStatus("idle"), COPY_FEEDBACK_MS);
  }

  const label =
    status === "copied" ? "Copiado" : status === "failed" ? "No se pudo copiar" : "Copiar";

  return (
    // aria-live="off": el cambio de texto no se anuncia ni relee dentro del registro de la conversación
    <div aria-live="off">
      <button type="button" onClick={copy} className={className}>
        {label}
        {status === "idle" && <span className="sr-only"> respuesta</span>}
      </button>
    </div>
  );
}

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep";

// Opción del grupo de radios. El radio real va oculto (sr-only) dentro de la etiqueta;
// el foco visible se pinta en la etiqueta con has-[:focus-visible].
function Option({ value, checked, onChange, item }) {
  return (
    <label
      className={`relative flex min-h-11 min-w-0 cursor-pointer items-center justify-center leaf-sm px-1 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink lg:min-h-14 lg:justify-start lg:gap-3 lg:px-4 lg:py-2 lg:[border-radius:20px_4px_20px_4px] ${
        checked ? "bg-white" : "hover:bg-white/18"
      }`}
    >
      <input
        type="radio"
        name="institution"
        value={value}
        checked={checked}
        onChange={onChange}
        className="sr-only"
      />
      {item ? (
        <span className="flex items-center justify-center lg:w-16 lg:shrink-0 lg:justify-start">
          <Logo
            src={item.logo}
            width={item.width}
            height={item.height}
            className={`h-6 lg:h-9 ${checked ? "text-deep" : "text-white"}`}
          />
        </span>
      ) : (
        <span aria-hidden="true" className="hidden lg:block lg:w-16 lg:shrink-0" />
      )}
      {/* En móvil solo se ve el logo; el nombre completo queda para lectores de pantalla */}
      <span
        className={`font-display font-semibold leading-snug text-ink lg:text-sm ${
          item ? "sr-only lg:not-sr-only" : "text-[13px]"
        }`}
      >
        {item ? item.fullName : "Las tres"}
      </span>
    </label>
  );
}

export default function Home() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState(null);
  const [conversationId, setConversationId] = useState(null);
  const [institution, setInstitution] = useState(null); // id o null (= las tres)

  const loadingRef = useRef(false); // evita envíos dobles antes de que React re-renderice
  const runRef = useRef(0); // identifica la conversación actual para ignorar respuestas viejas
  const lastMessageRef = useRef("");
  const idRef = useRef(0);
  const endRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, loading, slow, error]);

  // Temporizador del aviso "tarda más de lo normal": empieza de cero en cada envío
  // y se limpia al responder, fallar, desmontar o iniciar una nueva conversación.
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [loading]);

  // El textarea crece con el contenido (el tope de 160 px lo pone max-h-40) y vuelve a 1 línea al vaciarse.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
  }, [input]);

  // Cambiar de institución no borra la conversación: solo afecta a los envíos siguientes.
  async function ask(text) {
    const run = runRef.current;
    loadingRef.current = true;
    setSlow(false);
    setLoading(true);
    setError(null);
    try {
      const result = await requestReply({ message: text, conversationId, institution });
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
        setSlow(false);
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
    textareaRef.current?.focus();
    ask(text);
  }

  function retry() {
    if (loadingRef.current || !lastMessageRef.current) return;
    ask(lastMessageRef.current);
  }

  // Conserva la institución elegida.
  function newConversation() {
    runRef.current += 1;
    loadingRef.current = false;
    lastMessageRef.current = "";
    setMessages([]);
    setInput("");
    setLoading(false);
    setSlow(false);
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
  const selected = INSTITUTIONS.find((item) => item.id === institution) ?? null;
  const examples = selected ? selected.examples : DEFAULT_EXAMPLES;
  const showWelcome = messages.length === 0 && !loading;
  const newButtonBase = `min-h-11 shrink rounded-[14px_3px_14px_3px] px-3 font-display text-[13px] font-semibold leading-tight transition-colors ${FOCUS}`;

  return (
    <div className="flex h-dvh w-full flex-col overflow-x-hidden lg:flex-row lg:p-3">
      {/* Panel (escritorio) / cabecera (móvil): un solo conjunto de radios */}
      <aside className="flex shrink-0 flex-col gap-3 rounded-br-[32px] bg-brand px-4 py-3 text-ink lg:w-[340px] lg:gap-0 lg:overflow-y-auto lg:rounded-[56px_4px_56px_4px] lg:p-8">
        <div className="flex items-center justify-between gap-2">
          <Logo
            src="/marcas/laureate.png"
            width={639}
            height={106}
            label="Laureate"
            className="w-[130px] text-white lg:w-[190px]"
          />
          <button
            type="button"
            onClick={newConversation}
            className={`${newButtonBase} border border-ink/60 text-center hover:bg-white/18 lg:hidden`}
          >
            Nueva conversación
          </button>
        </div>

        <fieldset className="min-w-0 lg:mt-14">
          <legend className="sr-only font-display text-[22px] font-bold leading-snug text-white lg:not-sr-only lg:mb-4 lg:block">
            ¿Sobre qué institución quieres consultar?
          </legend>
          <div className="grid grid-cols-4 gap-2 lg:flex lg:flex-col">
            {INSTITUTIONS.map((item) => (
              <Option
                key={item.id}
                value={item.id}
                item={item}
                checked={institution === item.id}
                onChange={() => setInstitution(item.id)}
              />
            ))}
            <Option
              value="all"
              checked={institution === null}
              onChange={() => setInstitution(null)}
            />
          </div>
        </fieldset>

        <p className="mt-auto hidden pt-8 text-sm leading-snug text-ink lg:block">
          Prototipo de demostración. No es un canal oficial de atención.
        </p>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="mx-auto flex min-h-0 w-full max-w-[720px] flex-1 flex-col">
          <div className="hidden items-center justify-between gap-4 px-6 pb-2 pt-4 lg:flex">
            <p className="min-w-0 font-display text-[15px] font-semibold text-ink">
              <span className="sr-only">Consulta sobre: </span>
              {selected ? selected.fullName : "UPC, UPN y Cibertec"}
            </p>
            <button
              type="button"
              onClick={newConversation}
              className={`${newButtonBase} shrink-0 border border-field text-ink hover:bg-tint`}
            >
              Nueva conversación
            </button>
          </div>

          <div
            role="log"
            aria-live="polite"
            aria-label="Conversación"
            className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-5 lg:px-6"
          >
            <div className={showWelcome ? "mt-auto" : "sr-only"}>
              <h1 className="font-display text-[26px] font-bold leading-tight text-ink lg:text-[34px]">
                Asistente para estudiantes
              </h1>
              {showWelcome && (
                <>
                  <p className="mt-2 text-base leading-normal text-muted lg:text-[17px]">
                    Orientación sobre carreras, sedes y vida académica en UPC, UPN y Cibertec.
                  </p>
                  <ul className="mt-6 divide-y divide-line border-y border-line">
                    {examples.map((example) => (
                      <li key={example}>
                        <button
                          type="button"
                          onClick={() => send(example)}
                          className={`min-h-12 w-full px-2 py-2 text-left text-base leading-normal text-ink transition-colors hover:bg-tint lg:text-[17px] ${FOCUS}`}
                        >
                          {example}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>

            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="msg-in flex justify-end">
                  <div className="leaf max-w-[85%] whitespace-pre-wrap bg-deep px-4 py-2.5 text-base leading-normal text-white [overflow-wrap:anywhere] lg:text-[17px]">
                    <span className="sr-only">Tú: </span>
                    {m.content}
                  </div>
                </div>
              ) : (
                <div key={m.id} className="msg-in flex items-start gap-2">
                  <Avatar />
                  <div className="min-w-0 max-w-[85%]">
                    <div className="leaf whitespace-pre-wrap bg-surface px-4 py-2.5 text-base leading-normal text-ink [overflow-wrap:anywhere] lg:text-[17px]">
                      <span className="sr-only">Asistente: </span>
                      {m.content}
                    </div>
                    <CopyButton
                      text={m.content}
                      className={`mt-1 inline-flex min-h-8 items-center rounded-md px-2 font-display text-xs font-semibold text-muted transition-colors hover:bg-surface hover:text-ink ${FOCUS}`}
                    />
                  </div>
                </div>
              ),
            )}

            {loading && (
              <div className="msg-in flex items-start gap-2">
                <Avatar />
                <div className="min-w-0">
                  <div className="leaf inline-flex items-center gap-1 bg-surface px-4 py-4 text-muted">
                    <span className="sr-only">Escribiendo…</span>
                    <span aria-hidden="true" className="typing-dot" />
                    <span aria-hidden="true" className="typing-dot" />
                    <span aria-hidden="true" className="typing-dot" />
                  </div>
                  {slow && (
                    <p className="mt-1 text-sm text-muted">Está tardando más de lo normal…</p>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-3 rounded-lg border border-red-800 bg-white px-3 py-2 text-sm text-red-900"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-5 w-5 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7.5v5.5" />
                  <path d="M12 16.5h.01" />
                </svg>
                <span className="min-w-0 flex-1 text-base text-ink [overflow-wrap:anywhere]">
                  {error}
                </span>
                <button
                  type="button"
                  onClick={retry}
                  className={`rounded-md border border-red-800 px-3 py-1 font-display text-sm font-semibold text-red-900 transition-colors hover:bg-red-50 ${FOCUS}`}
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
            className="px-4 pb-3 pt-2 lg:px-6 lg:pb-4"
          >
            <label htmlFor="message" className="sr-only">
              Escribe tu mensaje
            </label>
            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                id="message"
                rows={1}
                maxLength={MAX_LENGTH}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Escribe tu mensaje…"
                className="max-h-40 min-h-11 min-w-0 flex-1 resize-none overflow-y-auto rounded-lg border border-field bg-transparent px-3 py-2.5 text-base leading-5 text-ink placeholder:text-muted focus:border-deep focus:outline-2 focus:outline-deep"
              />
              <button
                type="submit"
                aria-label="Enviar"
                disabled={!canSend}
                className={`leaf-sm flex h-11 w-11 shrink-0 items-center justify-center bg-deep text-white transition-colors hover:bg-deep-hover disabled:cursor-not-allowed disabled:bg-line disabled:text-muted ${FOCUS}`}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 19V5" />
                  <path d="m5 12 7-7 7 7" />
                </svg>
              </button>
            </div>
            {input.length >= COUNTER_FROM && (
              <p className="mt-1 text-right text-xs text-muted">
                {input.length}/{MAX_LENGTH}
              </p>
            )}
            <p className="mt-2 text-xs text-muted">
              No compartas datos personales o confidenciales. Las conversaciones se guardan y se
              procesan con un servicio de IA externo, que puede usarlas para mejorar.
            </p>
            <p className="mt-1 text-xs text-muted lg:hidden">
              Prototipo de demostración. No es un canal oficial de atención.
            </p>
          </form>
        </div>
      </main>
    </div>
  );
}