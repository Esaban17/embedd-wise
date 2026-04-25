import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback } from "react";
import { Button } from "@/components/ui/button";
import { ChatWidget } from "@/components/app/ChatWidget";
import {
  Sparkles,
  Upload,
  Code2,
  MessageSquare,
  Zap,
  Quote,
  Palette,
  Rocket,
  ArrowRight,
} from "lucide-react";

export const Route = createFileRoute("/")({
  component: Landing,
  head: () => ({
    meta: [
      { title: "Helio — Asistente AI para tu sitio web en 5 minutos" },
      {
        name: "description",
        content:
          "Sube tus documentos, copia el snippet y obtén un asistente AI inteligente embebible en cualquier sitio web. Streaming, citas a fuentes y diseño premium.",
      },
      { property: "og:title", content: "Helio — Asistente AI embebible" },
      {
        property: "og:description",
        content: "Convierte tus documentos en un chatbot inteligente embebible.",
      },
    ],
  }),
});

type Msg = { role: "user" | "assistant"; content: string };

function Landing() {
  const sendDemo = useCallback(async (messages: Msg[]) => {
    return fetch("/api/public/demo/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages }),
    });
  }, []);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="font-semibold tracking-tight">Helio</span>
          </Link>
          <nav className="flex items-center gap-2">
            <Link to="/auth">
              <Button variant="ghost" size="sm">Iniciar sesión</Button>
            </Link>
            <Link to="/auth">
              <Button size="sm">Crear cuenta</Button>
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-[-20%] h-[480px] w-[800px] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
        </div>
        <div className="mx-auto max-w-6xl px-4 pt-20 pb-16 text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary" />
            Powered by Lovable AI
          </div>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-bold tracking-tight text-foreground sm:text-5xl md:text-6xl">
            Asistente AI para tu sitio web{" "}
            <span className="bg-gradient-to-r from-primary to-primary-glow bg-clip-text text-transparent">
              en 5 minutos
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-muted-foreground sm:text-lg">
            Sube tus documentos, copia un snippet y tendrás un chatbot inteligente que responde con
            tu propio contenido — con citas a fuentes y streaming en tiempo real.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link to="/auth">
              <Button size="lg" className="gap-2">
                Crear cuenta gratis <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Button
              size="lg"
              variant="outline"
              onClick={() => {
                const btn = document.querySelector<HTMLButtonElement>(
                  "[aria-label='Abrir chat'], [aria-label='Cerrar chat']",
                );
                btn?.click();
              }}
            >
              Probar demo
            </Button>
          </div>
        </div>
      </section>

      {/* Cómo funciona */}
      <section className="border-y bg-muted/30 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center">
            <h2 className="text-3xl font-bold tracking-tight">Cómo funciona</h2>
            <p className="mt-3 text-muted-foreground">Tres pasos. Sin configuración compleja.</p>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: Upload,
                step: "01",
                title: "Sube tus documentos",
                desc: "Arrastra archivos .txt o .md a tu panel. Los procesamos y los convertimos en conocimiento listo para consulta.",
              },
              {
                icon: Code2,
                step: "02",
                title: "Copia el snippet",
                desc: "Una sola línea de código. Pégala en cualquier sitio HTML, WordPress, Webflow, lo que uses.",
              },
              {
                icon: Rocket,
                step: "03",
                title: "Listo, tu bot responde",
                desc: "Tus visitantes ven una burbuja de chat. El bot responde en tiempo real citando tus fuentes.",
              },
            ].map((s) => (
              <div
                key={s.step}
                className="group relative overflow-hidden rounded-2xl border bg-card p-6 transition-all hover:shadow-md"
              >
                <div className="absolute right-4 top-4 text-5xl font-bold text-muted/40">
                  {s.step}
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <s.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center">
            <h2 className="text-3xl font-bold tracking-tight">Todo lo que necesitas</h2>
            <p className="mt-3 text-muted-foreground">
              Funcionalidades premium que tus usuarios van a notar.
            </p>
          </div>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: Zap,
                title: "Streaming en vivo",
                desc: "Respuestas token por token, sin espera al final.",
              },
              {
                icon: Quote,
                title: "Citas a fuentes",
                desc: "Cada respuesta cita los documentos con [1] [2].",
              },
              {
                icon: Palette,
                title: "Tu marca",
                desc: "Personaliza color, nombre y mensaje de bienvenida.",
              },
              {
                icon: MessageSquare,
                title: "Historial completo",
                desc: "Revisa todas las conversaciones de tus usuarios.",
              },
            ].map((f) => (
              <div key={f.title} className="rounded-xl border bg-card p-5">
                <f.icon className="h-5 w-5 text-primary" />
                <h3 className="mt-3 font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t bg-gradient-to-b from-background to-accent/30 py-20">
        <div className="mx-auto max-w-3xl px-4 text-center">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            ¿Listo para añadir AI a tu sitio?
          </h2>
          <p className="mt-3 text-muted-foreground">
            Crea tu cuenta gratis y publica tu primer asistente en minutos.
          </p>
          <div className="mt-8 flex justify-center">
            <Link to="/auth">
              <Button size="lg" className="gap-2">
                Empezar ahora <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t py-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} Helio. Todos los derechos reservados.</span>
          <span>Hecho con Lovable</span>
        </div>
      </footer>

      {/* Real working demo widget */}
      <ChatWidget
        config={{
          name: "Asistente Helio",
          primaryColor: "#7C3AED",
          welcomeMessage:
            "¡Hola! Soy el asistente demo. Pregúntame lo que quieras sobre Helio: cómo funciona, qué incluye, cómo lo instalo… 👇",
        }}
        sendMessage={sendDemo}
      />
    </div>
  );
}
