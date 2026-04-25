import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Bot, ArrowRight } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/dashboard/")({
  component: BotsList,
});

interface BotRow {
  id: string;
  name: string;
  welcome_message: string;
  primary_color: string;
  created_at: string;
}

function BotsList() {
  const { user } = useAuth();
  const [bots, setBots] = useState<BotRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [welcome, setWelcome] = useState("¡Hola! ¿En qué puedo ayudarte hoy?");
  const [creating, setCreating] = useState(false);

  const load = async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from("bots")
      .select("id, name, welcome_message, primary_color, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) toast.error(error.message);
    else setBots(data ?? []);
    setLoading(false);
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [user]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setCreating(true);
    const { error } = await supabase.from("bots").insert({
      user_id: user.id, name, welcome_message: welcome,
    });
    setCreating(false);
    if (error) { toast.error(error.message); return; }
    setName(""); setOpen(false); toast.success("Bot creado");
    load();
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tus bots</h1>
          <p className="text-sm text-muted-foreground">Gestiona tus asistentes AI.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4" /> Crear bot</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Nuevo bot</DialogTitle></DialogHeader>
            <form onSubmit={create} className="space-y-3">
              <div>
                <Label htmlFor="name">Nombre</Label>
                <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Asistente de soporte" />
              </div>
              <div>
                <Label htmlFor="welcome">Mensaje de bienvenida</Label>
                <Input id="welcome" value={welcome} onChange={(e) => setWelcome(e.target.value)} />
              </div>
              <Button type="submit" className="w-full" disabled={creating}>
                {creating ? "Creando…" : "Crear"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : bots.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card p-12 text-center">
          <Bot className="mx-auto h-10 w-10 text-muted-foreground" />
          <h2 className="mt-3 font-semibold">Aún no tienes bots</h2>
          <p className="mt-1 text-sm text-muted-foreground">Crea tu primer asistente para empezar.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {bots.map((b) => (
            <Link key={b.id} to="/dashboard/$botId" params={{ botId: b.id }}
              className="group rounded-xl border bg-card p-5 transition-all hover:shadow-md">
              <div className="flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg text-white" style={{ background: b.primary_color }}>
                  <Bot className="h-5 w-5" />
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
              </div>
              <h3 className="mt-3 font-semibold">{b.name}</h3>
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{b.welcome_message}</p>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
