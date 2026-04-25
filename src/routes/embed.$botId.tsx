import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { ChatWidget, type ChatWidgetConfig } from "@/components/app/ChatWidget";

export const Route = createFileRoute("/embed/$botId")({
  component: EmbedPage,
  head: () => ({
    meta: [
      { title: "Asistente" },
      { name: "robots", content: "noindex" },
    ],
  }),
});

type Msg = { role: "user" | "assistant"; content: string };

function EmbedPage() {
  const { botId } = Route.useParams();
  const [config, setConfig] = useState<ChatWidgetConfig | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/public/widget/${botId}/config`)
      .then(async (r) => {
        if (!r.ok) throw new Error("not found");
        const data = await r.json();
        setConfig({
          name: data.name,
          primaryColor: data.primary_color,
          welcomeMessage: data.welcome_message,
        });
      })
      .catch(() => setError("Bot no encontrado"));
  }, [botId]);

  const sendMessage = useCallback(
    async (messages: Msg[]) => {
      return fetch(`/api/public/widget/${botId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages }),
      });
    },
    [botId],
  );

  // Notify parent iframe of size changes (open vs closed)
  const handleOpenChange = useCallback(
    (open: boolean) => {
      const dim = open ? { width: 420, height: 700 } : { width: 100, height: 100 };
      window.parent?.postMessage(
        { source: "helio-widget", botId, type: "resize", ...dim },
        "*",
      );
    },
    [botId],
  );

  if (error) {
    return (
      <div className="flex h-screen items-center justify-center bg-transparent">
        <p className="rounded bg-destructive px-3 py-1 text-xs text-destructive-foreground">
          {error}
        </p>
      </div>
    );
  }
  if (!config) return <div className="h-screen bg-transparent" />;

  return (
    <div className="h-screen w-screen bg-transparent">
      <ChatWidget config={config} sendMessage={sendMessage} onOpenChange={handleOpenChange} />
    </div>
  );
}
