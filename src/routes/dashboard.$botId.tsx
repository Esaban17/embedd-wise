import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ChatWidget, type SourceMeta } from "@/components/app/ChatWidget";
import { ingestDocument, deleteDocument } from "@/server/documents.functions";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Upload, Trash2, Copy, Check } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/dashboard/$botId")({
  component: BotPage,
});

interface Bot {
  id: string; name: string; system_prompt: string; primary_color: string; welcome_message: string;
}
interface Doc {
  id: string; filename: string; status: string; chunks_count: number; size_bytes: number; created_at: string; error_message: string | null;
}
interface Conv {
  id: string; source: string; started_at: string; messages: any;
}

function BotPage() {
  const { botId } = Route.useParams();
  const navigate = useNavigate();
  const [bot, setBot] = useState<Bot | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [convs, setConvs] = useState<Conv[]>([]);
  const [selectedConv, setSelectedConv] = useState<Conv | null>(null);
  const [tab, setTab] = useState("knowledge");
  const [copied, setCopied] = useState(false);

  const ingestFn = useServerFn(ingestDocument);
  const deleteFn = useServerFn(deleteDocument);

  const loadBot = useCallback(async () => {
    const { data } = await supabase.from("bots").select("*").eq("id", botId).maybeSingle();
    if (!data) { toast.error("Bot no encontrado"); navigate({ to: "/dashboard" }); return; }
    setBot(data as Bot);
  }, [botId, navigate]);

  const loadDocs = useCallback(async () => {
    const { data } = await supabase.from("documents").select("*").eq("bot_id", botId).order("created_at", { ascending: false });
    setDocs((data as Doc[]) ?? []);
  }, [botId]);

  const loadConvs = useCallback(async () => {
    const { data } = await supabase.from("conversations").select("*").eq("bot_id", botId).order("started_at", { ascending: false }).limit(100);
    setConvs((data as Conv[]) ?? []);
  }, [botId]);

  useEffect(() => { loadBot(); loadDocs(); loadConvs(); }, [loadBot, loadDocs, loadConvs]);

  // Poll docs while any is processing
  useEffect(() => {
    if (!docs.some((d) => d.status === "processing")) return;
    const t = setInterval(loadDocs, 2000);
    return () => clearInterval(t);
  }, [docs, loadDocs]);

  // ---- Upload ----
  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name)) { toast.error("Solo .txt o .md"); return; }
    if (file.size > 1_500_000) { toast.error("Máximo 1.5 MB"); return; }
    const content = await file.text();
    toast.loading("Procesando…", { id: "ing" });
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token ?? "";
      const headers = { Authorization: `Bearer ${token}` };

      const r = await ingestFn({ data: { botId, filename: file.name, content }, headers });
      if (r.ok) toast.success(`Indexado: ${r.chunks} fragmentos`, { id: "ing" });
      else toast.error(r.error ?? "Error", { id: "ing" });
      loadDocs();
    } catch (e: any) {
      toast.error(e?.message ?? "Error", { id: "ing" });
    }
  };

  const onDelete = async (id: string) => {
    if (!confirm("¿Eliminar este documento?")) return;
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token ?? "";
      const headers = { Authorization: `Bearer ${token}` };

      await deleteFn({ data: { documentId: id }, headers });
      toast.success("Eliminado");
      loadDocs();
    } catch (e: any) { toast.error(e?.message ?? "Error"); }
  };

  // ---- Settings save ----
  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bot) return;
    const { error } = await supabase.from("bots").update({
      name: bot.name, system_prompt: bot.system_prompt,
      primary_color: bot.primary_color, welcome_message: bot.welcome_message,
    }).eq("id", botId);
    if (error) toast.error(error.message);
    else toast.success("Guardado");
  };

  // ---- Playground send ----
  const sendPlayground = useCallback(async (messages: any[]) => {
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token ?? "";
    return fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ botId, messages }),
    });
  }, [botId]);

  // ---- Snippet ----
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const snippet = `<script src="${origin}/widget.js" data-bot-id="${botId}" async></script>`;
  const copySnippet = async () => {
    await navigator.clipboard.writeText(snippet);
    setCopied(true); setTimeout(() => setCopied(false), 1500);
    toast.success("Copiado");
  };

  if (!bot) return <main className="p-8 text-sm text-muted-foreground">Cargando…</main>;

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <Link to="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Volver
      </Link>
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg text-white" style={{ background: bot.primary_color }}>
          <span className="text-sm font-semibold">{bot.name.charAt(0).toUpperCase()}</span>
        </div>
        <div>
          <h1 className="text-xl font-bold">{bot.name}</h1>
          <p className="text-xs text-muted-foreground font-mono">{bot.id}</p>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="knowledge">Conocimiento</TabsTrigger>
          <TabsTrigger value="playground">Playground</TabsTrigger>
          <TabsTrigger value="settings">Ajustes</TabsTrigger>
          <TabsTrigger value="embed">Embed</TabsTrigger>
          <TabsTrigger value="conversations">Conversaciones</TabsTrigger>
        </TabsList>

        {/* Knowledge */}
        <TabsContent value="knowledge" className="mt-4">
          <div className="rounded-xl border bg-card p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-semibold">Documentos</h2>
                <p className="text-xs text-muted-foreground">Sube .txt o .md (máx. 1.5 MB)</p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                <Upload className="h-4 w-4" /> Subir
                <input type="file" accept=".txt,.md" className="hidden" onChange={onUpload} />
              </label>
            </div>
            {docs.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Aún no hay documentos.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Archivo</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Fragmentos</TableHead>
                    <TableHead>Tamaño</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {docs.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell className="font-medium">{d.filename}</TableCell>
                      <TableCell>
                        {d.status === "ready" && <Badge className="bg-green-500/15 text-green-700 hover:bg-green-500/15">Listo</Badge>}
                        {d.status === "processing" && <Badge className="bg-yellow-500/15 text-yellow-700 hover:bg-yellow-500/15">Procesando</Badge>}
                        {d.status === "error" && <Badge variant="destructive" title={d.error_message ?? ""}>Error</Badge>}
                      </TableCell>
                      <TableCell>{d.chunks_count}</TableCell>
                      <TableCell>{(d.size_bytes / 1024).toFixed(1)} KB</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{new Date(d.created_at).toLocaleString("es")}</TableCell>
                      <TableCell>
                        <Button size="icon" variant="ghost" onClick={() => onDelete(d.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </TabsContent>

        {/* Playground */}
        <TabsContent value="playground" className="mt-4">
          <div className="rounded-xl border bg-card p-5">
            <h2 className="font-semibold">Probar el bot</h2>
            <p className="mb-4 text-xs text-muted-foreground">Conversa con el conocimiento cargado.</p>
            <div className="mx-auto h-[600px] w-full max-w-md">
              <ChatWidget
                config={{ name: bot.name, primaryColor: bot.primary_color, welcomeMessage: bot.welcome_message }}
                sendMessage={sendPlayground}
                alwaysOpen
              />
            </div>
          </div>
        </TabsContent>

        {/* Settings */}
        <TabsContent value="settings" className="mt-4">
          <form onSubmit={saveSettings} className="grid gap-5 rounded-xl border bg-card p-5 md:grid-cols-2">
            <div className="space-y-3">
              <div>
                <Label htmlFor="bname">Nombre</Label>
                <Input id="bname" value={bot.name} onChange={(e) => setBot({ ...bot, name: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="bwel">Mensaje de bienvenida</Label>
                <Input id="bwel" value={bot.welcome_message} onChange={(e) => setBot({ ...bot, welcome_message: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="bcol">Color primario</Label>
                <div className="flex items-center gap-2">
                  <input id="bcol" type="color" value={bot.primary_color}
                    onChange={(e) => setBot({ ...bot, primary_color: e.target.value })}
                    className="h-9 w-14 cursor-pointer rounded border" />
                  <Input value={bot.primary_color} onChange={(e) => setBot({ ...bot, primary_color: e.target.value })} />
                </div>
              </div>
              <div>
                <Label htmlFor="bsys">Prompt de sistema</Label>
                <Textarea id="bsys" rows={10} value={bot.system_prompt} onChange={(e) => setBot({ ...bot, system_prompt: e.target.value })} />
              </div>
              <Button type="submit">Guardar</Button>
            </div>
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Vista previa</p>
              <div className="h-[500px] rounded-lg border bg-muted/30 p-2">
                <ChatWidget
                  config={{ name: bot.name, primaryColor: bot.primary_color, welcomeMessage: bot.welcome_message }}
                  sendMessage={sendPlayground}
                  alwaysOpen
                />
              </div>
            </div>
          </form>
        </TabsContent>

        {/* Embed */}
        <TabsContent value="embed" className="mt-4">
          <div className="rounded-xl border bg-card p-5">
            <h2 className="font-semibold">Snippet de instalación</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Copia y pega este código antes del cierre de <code>&lt;/body&gt;</code> en tu sitio.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <pre className="flex-1 overflow-x-auto rounded-lg bg-muted p-3 text-xs">
                <code>{snippet}</code>
              </pre>
              <Button variant="outline" onClick={copySnippet}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copiado" : "Copiar"}
              </Button>
            </div>
            <div className="mt-6">
              <p className="mb-2 text-xs font-medium text-muted-foreground">Vista previa del widget en vivo</p>
              <div className="relative h-[500px] overflow-hidden rounded-lg border bg-gradient-to-br from-muted/40 to-accent/20">
                <iframe src={`/embed/${botId}`} className="absolute inset-0 h-full w-full border-0" title="preview" />
              </div>
            </div>
          </div>
        </TabsContent>

        {/* Conversations */}
        <TabsContent value="conversations" className="mt-4">
          <div className="rounded-xl border bg-card p-5">
            <h2 className="mb-4 font-semibold">Historial</h2>
            {convs.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Aún no hay conversaciones.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Origen</TableHead>
                    <TableHead>Primer mensaje</TableHead>
                    <TableHead>Turnos</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {convs.map((c) => {
                    const msgs = Array.isArray(c.messages) ? c.messages : [];
                    const firstUser = msgs.find((m: any) => m.role === "user");
                    return (
                      <TableRow key={c.id} className="cursor-pointer" onClick={() => setSelectedConv(c)}>
                        <TableCell className="text-xs text-muted-foreground">{new Date(c.started_at).toLocaleString("es")}</TableCell>
                        <TableCell><Badge variant="outline">{c.source}</Badge></TableCell>
                        <TableCell className="max-w-md truncate">{firstUser?.content ?? "—"}</TableCell>
                        <TableCell>{msgs.length}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>

          <Sheet open={!!selectedConv} onOpenChange={(o) => !o && setSelectedConv(null)}>
            <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
              <SheetHeader>
                <SheetTitle>Conversación</SheetTitle>
              </SheetHeader>
              {selectedConv && (
                <div className="mt-4 space-y-3">
                  {(Array.isArray(selectedConv.messages) ? selectedConv.messages : []).map((m: any, i: number) => (
                    <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                      <div className={"max-w-[85%] rounded-2xl px-3 py-2 text-sm " + (m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted")}>
                        <p className="whitespace-pre-wrap">{m.content}</p>
                        {m.sources?.length > 0 && (
                          <ul className="mt-2 space-y-1 border-t pt-2 text-[11px] opacity-80">
                            {m.sources.map((s: SourceMeta) => (
                              <li key={s.n}>[{s.n}] {s.filename}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SheetContent>
          </Sheet>
        </TabsContent>
      </Tabs>
    </main>
  );
}
