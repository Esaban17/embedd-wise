import { useEffect, useRef, useState, useCallback } from "react";
import { MessageCircle, X, Send, Sparkles } from "lucide-react";

export interface ChatWidgetConfig {
  name: string;
  primaryColor: string;
  welcomeMessage: string;
}

export interface SourceMeta {
  n: number;
  filename: string;
  preview: string;
  similarity: number;
}

interface Msg {
  role: "user" | "assistant";
  content: string;
  sources?: SourceMeta[];
}

interface Props {
  config: ChatWidgetConfig;
  /** Async function that returns a streaming Response from the chat endpoint */
  sendMessage: (messages: Msg[]) => Promise<Response>;
  /** Notify parent (e.g. iframe parent) when open state changes */
  onOpenChange?: (open: boolean) => void;
  /** When true, renders the widget always-open inline (for previews) */
  alwaysOpen?: boolean;
}

export function ChatWidget({ config, sendMessage, onOpenChange, alwaysOpen }: Props) {
  const [open, setOpen] = useState(!!alwaysOpen);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Msg[]>([
    { role: "assistant", content: config.welcomeMessage },
  ]);
  const [busy, setBusy] = useState(false);
  const [expandedSources, setExpandedSources] = useState<Record<number, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, busy]);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    const next: Msg[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setBusy(true);
    try {
      const resp = await sendMessage(next);
      if (!resp.ok || !resp.body) {
        let errMsg = "Hubo un error procesando tu mensaje.";
        if (resp.status === 429) errMsg = "Demasiadas peticiones. Intenta en unos segundos.";
        if (resp.status === 402) errMsg = "Sin créditos disponibles.";
        setMessages((p) => [...p, { role: "assistant", content: errMsg }]);
        return;
      }
      // start streaming assistant reply
      let acc = "";
      let started = false;
      const reader = resp.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) !== -1) {
          let line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || !line.trim()) continue;
          if (!line.startsWith("data: ")) continue;
          const j = line.slice(6).trim();
          if (j === "[DONE]") continue;
          try {
            const p = JSON.parse(j);
            const delta = p.choices?.[0]?.delta?.content as string | undefined;
            if (delta) {
              acc += delta;
              setMessages((prev) => {
                if (!started) {
                  started = true;
                  return [...prev, { role: "assistant", content: acc }];
                }
                const copy = prev.slice();
                copy[copy.length - 1] = { ...copy[copy.length - 1], content: acc };
                return copy;
              });
            }
          } catch {
            buf = line + "\n" + buf;
            break;
          }
        }
      }
    } catch (e) {
      console.error(e);
      setMessages((p) => [...p, { role: "assistant", content: "Error de conexión." }]);
    } finally {
      setBusy(false);
    }
  }, [input, busy, messages, sendMessage]);

  const color = config.primaryColor || "#7C3AED";

  // Renderiza contenido con footnotes [1] [2] como superíndices accent
  const renderWithFootnotes = (text: string) => {
    const parts = text.split(/(\[\d+\])/g);
    return parts.map((p, i) => {
      const m = p.match(/^\[(\d+)\]$/);
      if (m) {
        return (
          <sup
            key={i}
            className="ml-0.5 inline-block rounded px-1 text-[10px] font-semibold"
            style={{ background: `${color}1f`, color }}
          >
            {m[1]}
          </sup>
        );
      }
      return <span key={i}>{p}</span>;
    });
  };

  return (
    <div className="font-sans">
      {/* Floating bubble */}
      {!alwaysOpen && (
        <button
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "Cerrar chat" : "Abrir chat"}
          className="fixed bottom-4 right-4 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg transition-transform hover:scale-105 active:scale-95"
          style={{ background: color }}
        >
          {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
        </button>
      )}

      {/* Window */}
      {(open || alwaysOpen) && (
        <div
          className={
            alwaysOpen
              ? "flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-card shadow-xl"
              : "fixed bottom-20 right-4 flex h-[600px] w-[380px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl animate-fade-up"
          }
        >
          {/* Header */}
          <div
            className="flex items-center justify-between px-4 py-3 text-white"
            style={{ background: color }}
          >
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold leading-none">{config.name}</p>
                <p className="mt-1 text-[11px] opacity-80">En línea</p>
              </div>
            </div>
            {!alwaysOpen && (
              <button
                onClick={() => setOpen(false)}
                aria-label="Cerrar"
                className="rounded p-1 hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-muted/30 px-3 py-3">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={m.role === "user" ? "flex justify-end" : "flex justify-start"}
              >
                <div
                  className={
                    m.role === "user"
                      ? "max-w-[80%] rounded-2xl rounded-br-sm px-3 py-2 text-sm text-white"
                      : "max-w-[85%] rounded-2xl rounded-bl-sm bg-background px-3 py-2 text-sm text-foreground shadow-sm"
                  }
                  style={m.role === "user" ? { background: color } : undefined}
                >
                  <div className="whitespace-pre-wrap leading-relaxed">
                    {renderWithFootnotes(m.content)}
                  </div>
                  {m.role === "assistant" && m.sources && m.sources.length > 0 && (
                    <div className="mt-2 border-t pt-2">
                      <button
                        className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
                        onClick={() =>
                          setExpandedSources((s) => ({ ...s, [idx]: !s[idx] }))
                        }
                      >
                        {expandedSources[idx] ? "Ocultar" : "Ver"} fuentes ({m.sources.length})
                      </button>
                      {expandedSources[idx] && (
                        <ul className="mt-2 space-y-1.5">
                          {m.sources.map((s) => (
                            <li
                              key={s.n}
                              className="rounded-md border bg-muted/40 px-2 py-1.5 text-[11px]"
                            >
                              <div className="flex items-center gap-1 font-semibold">
                                <span style={{ color }}>[{s.n}]</span>
                                <span className="truncate">{s.filename}</span>
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-muted-foreground">
                                {s.preview}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm bg-background px-3 py-2 text-sm shadow-sm">
                  <div className="flex gap-1">
                    <span className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]"></span>
                    <span className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]"></span>
                    <span className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground"></span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="flex items-end gap-2 border-t bg-card p-2"
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              rows={1}
              placeholder="Escribe tu mensaje…"
              className="max-h-32 flex-1 resize-none rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:ring-2"
              style={{ ["--tw-ring-color" as any]: color }}
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Enviar"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-white transition-opacity disabled:opacity-40"
              style={{ background: color }}
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
