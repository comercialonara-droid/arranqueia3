import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock, CheckCircle2, ClipboardList, Compass, MessageSquareText, Plus, Sparkles, Trash2, Users } from "lucide-react";
import { del, get, patch, post, put } from "@/lib/api";
import { PageHeader, useMe } from "@/components/app/Shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// ───────────────────────── tipos ─────────────────────────

type Frente = "atendimento" | "vendas" | "operacao" | "marketing" | "gestao";
type Resposta = "sim" | "parcial" | "nao";
interface FrenteDef {
  id: Frente;
  nome: string;
  resumo: string;
  perguntas: { id: string; texto: string; acao: string }[];
}
interface Notas {
  geral: number | null;
  frentes: Record<Frente, number | null>;
  respondidas: number;
  total: number;
}
interface Diagnostico {
  id: number;
  titulo: string;
  respostas: Record<string, Resposta>;
  observacoes: Partial<Record<Frente, string>>;
  resumo: string | null;
  nota: number | null;
  notas: Notas;
  criado_por: string | null;
  created_at: string;
  updated_at: string;
}
type AcaoStatus = "a_fazer" | "fazendo" | "feito";
interface Acao {
  id: number;
  frente: Frente;
  titulo: string;
  detalhe: string | null;
  responsavel: string | null;
  prazo: string | null;
  prioridade: "alta" | "media" | "baixa";
  status: AcaoStatus;
  concluida_em: string | null;
}
type EncontroTipo = "visita" | "online" | "treinamento" | "revisao";
interface Encontro {
  id: number;
  data: string;
  tipo: EncontroTipo;
  titulo: string;
  consultor: string | null;
  participantes: string | null;
  resumo: string | null;
  proximos_passos: string | null;
}
interface Data {
  frentes: FrenteDef[];
  diagnosticos: Omit<Diagnostico, "respostas" | "observacoes">[];
  atual: Diagnostico | null;
  acoes: Acao[];
  encontros: Encontro[];
  resumo: { acoes: { total: number; feitas: number; fazendo: number; atrasadas: number }; proximo_encontro: Encontro | null; ultimo_encontro: Encontro | null };
}

const FRENTE_COR: Record<Frente, string> = { atendimento: "#5b8def", vendas: "#f2b705", operacao: "#3fb37a", marketing: "#c084fc", gestao: "#ef8b45" };
const STATUS_LABEL: Record<AcaoStatus, string> = { a_fazer: "A fazer", fazendo: "Fazendo", feito: "Feito" };
const PRIO_LABEL = { alta: "Alta", media: "Média", baixa: "Baixa" } as const;
const TIPO_LABEL: Record<EncontroTipo, string> = { visita: "Visita na loja", online: "Reunião online", treinamento: "Treinamento do time", revisao: "Revisão de números" };
const RESP: { v: Resposta; t: string }[] = [
  { v: "sim", t: "Sim" },
  { v: "parcial", t: "Em parte" },
  { v: "nao", t: "Não" },
];

const faixa = (n: number | null) => (n == null ? { t: "Sem nota", c: "text-muted-foreground" } : n >= 70 ? { t: "Forte", c: "text-[#8fe0b5]" } : n >= 40 ? { t: "Em ajuste", c: "text-[#ffd860]" } : { t: "Crítico", c: "text-[#ffab9c]" });
const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
const dataHoraBR = (iso: string) => new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

// ───────────────────────── página ─────────────────────────

export default function Consultoria() {
  const qc = useQueryClient();
  const me = useMe();
  const q = useQuery({ queryKey: ["consultoria"], queryFn: () => get<Data>("/api/consultoria") });
  const [diagId, setDiagId] = useState<number | null>(null);
  const [tab, setTab] = useState("diagnostico");
  const [novoDiag, setNovoDiag] = useState(false);
  const d = q.data;

  const selId = diagId ?? d?.atual?.id ?? null;
  const diag = useQuery({
    queryKey: ["consultoria", "diag", selId],
    queryFn: () => get<Diagnostico>(`/api/consultoria/diagnosticos/${selId}`),
    enabled: !!selId,
    initialData: d?.atual && d.atual.id === selId ? d.atual : undefined,
  });

  const gerar = useMutation({
    mutationFn: (id: number) => post<{ criadas: number }>(`/api/consultoria/diagnosticos/${id}/gerar-acoes`),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["consultoria"] });
      toast.success(r.criadas ? `${r.criadas} ações entraram no plano.` : "Nenhuma ação nova: as recomendações já estão no plano.");
      setTab("plano");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isPending) return <PageSkeleton />;
  if (q.isError || !d) return <p className="text-muted-foreground">Não foi possível carregar a consultoria. Recarregue a página.</p>;

  const atual = diag.data ?? d.atual;
  const prog = d.resumo.acoes;

  return (
    <div className="mx-auto max-w-[1320px]">
      <PageHeader
        title="Consultoria"
        description="O método da FA Veículos aplicado na sua loja: diagnóstico das cinco frentes, plano de ação e o registro de cada encontro com o consultor."
        actions={
          <Button onClick={() => setNovoDiag(true)}>
            <Plus /> Novo diagnóstico
          </Button>
        }
      />

      {/* resumo */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.1fr_1.4fr_1fr]">
        <section className="glow-card lit flex min-w-0 items-center gap-5 rounded-2xl p-5">
          <ScoreRing value={atual?.notas.geral ?? null} />
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Nota da loja</p>
            <p className={cn("text-2xl font-semibold", faixa(atual?.notas.geral ?? null).c)}>{faixa(atual?.notas.geral ?? null).t}</p>
            <p className="mt-1 truncate text-sm text-muted-foreground">{atual ? `${atual.titulo} · ${dataBR(atual.updated_at)}` : "Ainda sem diagnóstico"}</p>
            {atual && (
              <p className="text-xs text-muted-foreground">
                {atual.notas.respondidas} de {atual.notas.total} perguntas respondidas
              </p>
            )}
          </div>
        </section>

        <section className="glow-card rounded-2xl p-5">
          <p className="text-sm text-muted-foreground">As cinco frentes</p>
          <ul className="mt-3 space-y-2.5">
            {d.frentes.map((f) => {
              const v = atual?.notas.frentes[f.id] ?? null;
              return (
                <li key={f.id} className="grid grid-cols-[92px_1fr_40px] items-center gap-3 text-sm">
                  <span className="truncate text-white/90">{f.nome}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${v ?? 0}%`, background: FRENTE_COR[f.id] }} />
                  </span>
                  <span className="num text-right text-base text-white">{v ?? "–"}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="grid gap-4">
          <div className="glow-card flex items-center gap-4 rounded-2xl px-4 py-3.5">
            <span className="icon-tile verde size-10">
              <CheckCircle2 className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Plano de ação</p>
              <p className="flex items-baseline gap-2">
                <span className="num text-[26px] font-semibold leading-none text-white">
                  {prog.feitas}/{prog.total}
                </span>
                <span className="truncate text-xs text-muted-foreground">{prog.atrasadas ? `${prog.atrasadas} atrasadas` : prog.fazendo ? `${prog.fazendo} em andamento` : "concluídas"}</span>
              </p>
            </div>
          </div>
          <div className="glow-card flex items-center gap-4 rounded-2xl px-4 py-3.5">
            <span className="icon-tile amarelo size-10">
              <CalendarClock className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Próximo encontro</p>
              <p className="truncate font-medium text-white">{d.resumo.proximo_encontro ? dataHoraBR(d.resumo.proximo_encontro.data) : "Nada marcado"}</p>
              {d.resumo.proximo_encontro && <p className="truncate text-xs text-muted-foreground">{d.resumo.proximo_encontro.titulo}</p>}
            </div>
          </div>
        </section>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <TabsList>
          <TabsTrigger value="diagnostico">
            <Compass /> Diagnóstico
          </TabsTrigger>
          <TabsTrigger value="plano">
            <ClipboardList /> Plano de ação
          </TabsTrigger>
          <TabsTrigger value="encontros">
            <Users /> Encontros
          </TabsTrigger>
        </TabsList>

        <TabsContent value="diagnostico" className="mt-4">
          {!atual ? (
            <EmptyDiag onStart={() => setNovoDiag(true)} />
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <Select value={String(selId)} onValueChange={(v) => setDiagId(Number(v))}>
                  <SelectTrigger className="w-[320px] max-w-full" aria-label="Diagnóstico">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {d.diagnosticos.map((x) => (
                      <SelectItem key={x.id} value={String(x.id)}>
                        {x.titulo} · {dataBR(x.created_at)} · nota {x.nota ?? "–"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="secondary" onClick={() => gerar.mutate(atual.id)} disabled={gerar.isPending}>
                  <Sparkles /> Gerar plano de ação
                </Button>
              </div>
              <DiagEditor key={atual.id} frentes={d.frentes} diag={atual} />
            </>
          )}
        </TabsContent>

        <TabsContent value="plano" className="mt-4">
          <Plano acoes={d.acoes} frentes={d.frentes} />
        </TabsContent>

        <TabsContent value="encontros" className="mt-4">
          <Encontros encontros={d.encontros} consultorPadrao={me?.usuario.role === "admin" ? me.usuario.nome : ""} />
        </TabsContent>
      </Tabs>

      <NovoDiagnostico open={novoDiag} onOpenChange={setNovoDiag} temAnterior={!!d.atual} onCreated={(id) => setDiagId(id)} />
    </div>
  );
}

// ───────────────────────── nota ─────────────────────────

function ScoreRing({ value }: { value: number | null }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = value ?? 0;
  const color = value == null ? "#2a3644" : v >= 70 ? "#3fb37a" : v >= 40 ? "#f2b705" : "#ef5b45";
  return (
    <svg viewBox="0 0 100 100" className="size-[104px] shrink-0" role="img" aria-label={value == null ? "Sem nota" : `Nota ${value} de 100`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="#1d2732" strokeWidth="9" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 50 50)" style={{ filter: `drop-shadow(0 0 6px ${color}66)`, transition: "stroke-dasharray .6s" }} />
      <text x="50" y="55" textAnchor="middle" className="num" fontSize="28" fontWeight="600" fill="#fff">
        {value ?? "–"}
      </text>
    </svg>
  );
}

function EmptyDiag({ onStart }: { onStart: () => void }) {
  return (
    <div className="glow-card rounded-2xl p-8 text-center">
      <span className="icon-tile mx-auto size-12">
        <Compass className="size-6" />
      </span>
      <h2 className="mt-4 text-2xl font-semibold text-white">Comece pelo diagnóstico</h2>
      <p className="mx-auto mt-2 max-w-[56ch] text-muted-foreground">
        São 30 perguntas sobre atendimento, vendas, operação, marketing e gestão. Cada resposta vira uma nota de 0 a 100, e o que não estiver em dia vira uma ação no plano.
      </p>
      <Button className="mt-5" onClick={onStart}>
        Começar o diagnóstico
      </Button>
    </div>
  );
}

// ───────────────────────── diagnóstico ─────────────────────────

function DiagEditor({ frentes, diag }: { frentes: FrenteDef[]; diag: Diagnostico }) {
  const qc = useQueryClient();
  const [resp, setResp] = useState<Record<string, Resposta>>(diag.respostas);
  const [obs, setObs] = useState<Partial<Record<Frente, string>>>(diag.observacoes);
  const [salvo, setSalvo] = useState<"ok" | "salvando" | "erro">("ok");
  const timer = useRef<number | null>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSalvo("salvando");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      try {
        await put(`/api/consultoria/diagnosticos/${diag.id}`, { respostas: resp, observacoes: obs });
        setSalvo("ok");
        qc.invalidateQueries({ queryKey: ["consultoria"] });
      } catch {
        setSalvo("erro");
      }
    }, 700);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [resp, obs, diag.id, qc]);

  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">
        {salvo === "salvando" ? "Salvando…" : salvo === "erro" ? "Não foi possível salvar. Confira a conexão." : "Tudo salvo. As notas se atualizam a cada resposta."}
      </p>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {frentes.map((f) => {
          const respondidas = f.perguntas.filter((p) => resp[p.id]).length;
          return (
            <section key={f.id} className="glow-card rounded-2xl p-5">
              <header className="flex items-baseline justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="size-3 rounded-full" style={{ background: FRENTE_COR[f.id], boxShadow: `0 0 10px ${FRENTE_COR[f.id]}` }} aria-hidden />
                  <div>
                    <h3 className="text-xl font-semibold text-white">{f.nome}</h3>
                    <p className="text-sm text-muted-foreground">{f.resumo}</p>
                  </div>
                </div>
                <span className="num shrink-0 text-sm text-muted-foreground">
                  {respondidas}/{f.perguntas.length}
                </span>
              </header>
              <ol className="mt-4 space-y-3">
                {f.perguntas.map((p) => (
                  <li key={p.id} className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-[15px] leading-snug text-white/90">{p.texto}</span>
                    <div role="radiogroup" aria-label={p.texto} className="flex shrink-0 gap-1 rounded-lg bg-muted p-1">
                      {RESP.map((o) => {
                        const on = resp[p.id] === o.v;
                        return (
                          <button
                            key={o.v}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => setResp((r) => ({ ...r, [p.id]: o.v }))}
                            className={cn(
                              "rounded-md px-3 py-1.5 text-sm transition-colors",
                              on ? (o.v === "sim" ? "bg-verde text-white" : o.v === "parcial" ? "bg-faixa text-ink" : "bg-sinal text-white") : "text-muted-foreground hover:text-white",
                            )}
                          >
                            {o.t}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ol>
              <Label htmlFor={`obs-${f.id}`} className="mt-4 block text-sm text-muted-foreground">
                Observações do consultor
              </Label>
              <Textarea id={`obs-${f.id}`} className="mt-1.5 min-h-[72px]" value={obs[f.id] ?? ""} onChange={(e) => setObs((o) => ({ ...o, [f.id]: e.target.value }))} placeholder="O que foi visto na loja nesta frente" />
            </section>
          );
        })}
      </div>
    </div>
  );
}

function NovoDiagnostico({ open, onOpenChange, temAnterior, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; temAnterior: boolean; onCreated: (id: number) => void }) {
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState("");
  const [copiar, setCopiar] = useState(true);
  useEffect(() => {
    if (open) setTitulo(`Diagnóstico de ${new Date().toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}`);
  }, [open]);
  const m = useMutation({
    mutationFn: () => post<Diagnostico>("/api/consultoria/diagnosticos", { titulo, copiar_ultimo: temAnterior && copiar }),
    onSuccess: (dg) => {
      qc.invalidateQueries({ queryKey: ["consultoria"] });
      onCreated(dg.id);
      onOpenChange(false);
      toast.success("Diagnóstico criado.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Novo diagnóstico</DialogTitle>
          <DialogDescription>Faça um diagnóstico no começo da consultoria e repita a cada ciclo para ver a evolução da loja.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="nd-t">Nome</Label>
            <Input id="nd-t" className="mt-1.5" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          </div>
          {temAnterior && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={copiar} onChange={(e) => setCopiar(e.target.checked)} className="size-4 accent-[var(--faixa)]" />
              Começar com as respostas do último diagnóstico
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={() => m.mutate()} disabled={m.isPending || titulo.trim().length < 3}>
            Criar diagnóstico
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────── plano de ação ─────────────────────────

function Plano({ acoes, frentes }: { acoes: Acao[]; frentes: FrenteDef[] }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Partial<Acao> | null>(null);
  const [filtro, setFiltro] = useState<Frente | "todas">("todas");
  const lista = useMemo(() => acoes.filter((a) => filtro === "todas" || a.frente === filtro), [acoes, filtro]);
  const mover = useMutation({
    mutationFn: ({ id, status }: { id: number; status: AcaoStatus }) => patch(`/api/consultoria/acoes/${id}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["consultoria"] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const nomeFrente = Object.fromEntries(frentes.map((f) => [f.id, f.nome])) as Record<Frente, string>;
  const atrasada = (a: Acao) => a.status !== "feito" && !!a.prazo && a.prazo < hoje();

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por frente">
          {(["todas", ...frentes.map((f) => f.id)] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFiltro(f)}
              className={cn("rounded-full border px-3 py-1.5 text-sm transition-colors", filtro === f ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-white")}
            >
              {f === "todas" ? "Todas" : nomeFrente[f]}
            </button>
          ))}
        </div>
        <Button onClick={() => setEdit({ frente: filtro === "todas" ? "vendas" : filtro, prioridade: "media", status: "a_fazer" })}>
          <Plus /> Nova ação
        </Button>
      </div>
      {acoes.length === 0 ? (
        <p className="glow-card rounded-2xl p-6 text-muted-foreground">O plano está vazio. Responda o diagnóstico e toque em "Gerar plano de ação", ou crie uma ação.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {(["a_fazer", "fazendo", "feito"] as AcaoStatus[]).map((s) => {
            const col = lista.filter((a) => a.status === s);
            return (
              <section key={s} className="rounded-2xl border border-border bg-[#0f151b]/60 p-3">
                <header className="flex items-baseline justify-between px-1 pb-2">
                  <h3 className="text-lg font-semibold text-white">{STATUS_LABEL[s]}</h3>
                  <span className="num text-sm text-muted-foreground">{col.length}</span>
                </header>
                <ul className="space-y-2">
                  {col.map((a) => (
                    <li key={a.id} className="glow-card rounded-xl p-3">
                      <button className="block w-full text-left" onClick={() => setEdit(a)}>
                        <span className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded-full px-2 py-0.5" style={{ background: `${FRENTE_COR[a.frente]}26`, color: FRENTE_COR[a.frente] }}>
                            {nomeFrente[a.frente]}
                          </span>
                          {a.prioridade === "alta" && <span className="rounded-full bg-sinal/15 px-2 py-0.5 text-[#ffab9c]">Prioridade alta</span>}
                          {atrasada(a) && <span className="rounded-full bg-faixa/15 px-2 py-0.5 text-[#ffd860]">Atrasada</span>}
                        </span>
                        <span className={cn("mt-2 block text-[15px] leading-snug text-white", a.status === "feito" && "text-white/60 line-through decoration-white/30")}>{a.titulo}</span>
                        <span className="mt-1.5 block text-xs text-muted-foreground">
                          {[a.responsavel, a.prazo ? `até ${a.prazo.split("-").reverse().slice(0, 2).join("/")}` : null].filter(Boolean).join(" · ") || "Sem responsável"}
                        </span>
                      </button>
                      <div className="mt-2 flex gap-1">
                        {(["a_fazer", "fazendo", "feito"] as AcaoStatus[])
                          .filter((x) => x !== a.status)
                          .map((x) => (
                            <button key={x} onClick={() => mover.mutate({ id: a.id, status: x })} className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:border-white/30 hover:text-white">
                              {x === "feito" ? "Concluir" : `Mover para ${STATUS_LABEL[x].toLowerCase()}`}
                            </button>
                          ))}
                      </div>
                    </li>
                  ))}
                  {col.length === 0 && <li className="px-1 py-3 text-sm text-muted-foreground">Nada aqui.</li>}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <AcaoDialog acao={edit} frentes={frentes} onClose={() => setEdit(null)} />
    </div>
  );
}

function AcaoDialog({ acao, frentes, onClose }: { acao: Partial<Acao> | null; frentes: FrenteDef[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Partial<Acao>>({});
  useEffect(() => setF(acao ?? {}), [acao]);
  const salvar = useMutation({
    mutationFn: () => {
      const body = { frente: f.frente, titulo: f.titulo, detalhe: f.detalhe || null, responsavel: f.responsavel || null, prazo: f.prazo || null, prioridade: f.prioridade, status: f.status };
      return f.id ? patch(`/api/consultoria/acoes/${f.id}`, body) : post("/api/consultoria/acoes", body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["consultoria"] });
      toast.success(f.id ? "Ação salva." : "Ação criada.");
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const apagar = useMutation({
    mutationFn: () => del(`/api/consultoria/acoes/${f.id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["consultoria"] });
      toast.success("Ação removida.");
      onClose();
    },
  });
  return (
    <Dialog open={!!acao} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{f.id ? "Editar ação" : "Nova ação"}</DialogTitle>
          <DialogDescription>Uma ação clara, com responsável e prazo, é o que faz o plano sair do papel.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label htmlFor="ac-t">Ação</Label>
            <Textarea id="ac-t" className="mt-1.5 min-h-[64px]" value={f.titulo ?? ""} onChange={(e) => setF({ ...f, titulo: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Frente</Label>
              <Select value={f.frente} onValueChange={(v) => setF({ ...f, frente: v as Frente })}>
                <SelectTrigger className="mt-1.5 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {frentes.map((x) => (
                    <SelectItem key={x.id} value={x.id}>
                      {x.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Prioridade</Label>
              <Select value={f.prioridade} onValueChange={(v) => setF({ ...f, prioridade: v as Acao["prioridade"] })}>
                <SelectTrigger className="mt-1.5 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["alta", "media", "baixa"] as const).map((x) => (
                    <SelectItem key={x} value={x}>
                      {PRIO_LABEL[x]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="ac-r">Responsável</Label>
              <Input id="ac-r" className="mt-1.5" value={f.responsavel ?? ""} onChange={(e) => setF({ ...f, responsavel: e.target.value })} placeholder="Ex.: Beto" />
            </div>
            <div>
              <Label htmlFor="ac-p">Prazo</Label>
              <Input id="ac-p" type="date" className="mt-1.5" value={f.prazo ?? ""} onChange={(e) => setF({ ...f, prazo: e.target.value })} />
            </div>
          </div>
          <div>
            <Label htmlFor="ac-d">Detalhes</Label>
            <Textarea id="ac-d" className="mt-1.5 min-h-[64px]" value={f.detalhe ?? ""} onChange={(e) => setF({ ...f, detalhe: e.target.value })} placeholder="Como fazer, combinados, links" />
          </div>
        </div>
        <DialogFooter className="sm:justify-between">
          {f.id ? (
            <Button variant="ghost" className="text-sinal" onClick={() => apagar.mutate()}>
              <Trash2 /> Remover
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button onClick={() => salvar.mutate()} disabled={salvar.isPending || (f.titulo ?? "").trim().length < 3}>
              {f.id ? "Salvar ação" : "Criar ação"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────── encontros ─────────────────────────

function Encontros({ encontros, consultorPadrao }: { encontros: Encontro[]; consultorPadrao: string }) {
  const [edit, setEdit] = useState<Partial<Encontro> | null>(null);
  const agora = new Date().toISOString().slice(0, 16);
  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setEdit({ tipo: "online", consultor: consultorPadrao, data: `${hoje()}T10:00` })}>
          <Plus /> Registrar encontro
        </Button>
      </div>
      {encontros.length === 0 ? (
        <p className="glow-card rounded-2xl p-6 text-muted-foreground">Nenhum encontro registrado. Marque a primeira visita do consultor ou registre uma reunião.</p>
      ) : (
        <ol className="relative space-y-3 border-l border-border pl-6">
          {encontros.map((e) => {
            const futuro = e.data >= agora;
            return (
              <li key={e.id} className="relative">
                <span className={cn("absolute -left-[31px] top-5 size-3 rounded-full border-2 border-pista", futuro ? "bg-faixa shadow-[0_0_10px_var(--faixa)]" : "bg-[#5b8def]")} aria-hidden />
                <button onClick={() => setEdit(e)} className="glow-card block w-full rounded-2xl p-4 text-left transition-colors hover:border-white/20">
                  <span className="flex flex-wrap items-center gap-2 text-sm">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs", futuro ? "bg-faixa/15 text-[#ffd860]" : "bg-[#5b8def]/15 text-[#a9c4ff]")}>{futuro ? "Marcado" : "Realizado"}</span>
                    <span className="text-muted-foreground">
                      {dataHoraBR(e.data)} · {TIPO_LABEL[e.tipo]}
                    </span>
                  </span>
                  <span className="mt-1.5 block text-lg font-semibold text-white">{e.titulo}</span>
                  {e.resumo && <span className="mt-1 line-clamp-2 block text-[15px] text-white/80">{e.resumo}</span>}
                  {e.proximos_passos && (
                    <span className="mt-2 flex gap-2 text-sm text-muted-foreground">
                      <MessageSquareText className="mt-0.5 size-4 shrink-0" /> <span className="line-clamp-2">{e.proximos_passos}</span>
                    </span>
                  )}
                  {(e.consultor || e.participantes) && <span className="mt-2 block text-xs text-muted-foreground">{[e.consultor && `Consultor: ${e.consultor}`, e.participantes && `Com: ${e.participantes}`].filter(Boolean).join(" · ")}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <EncontroDialog enc={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

function EncontroDialog({ enc, onClose }: { enc: Partial<Encontro> | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Partial<Encontro>>({});
  useEffect(() => setF(enc ? { ...enc, data: enc.data?.slice(0, 16) } : {}), [enc]);
  const salvar = useMutation({
    mutationFn: () => {
      const body = { data: f.data, tipo: f.tipo, titulo: f.titulo, consultor: f.consultor || null, participantes: f.participantes || null, resumo: f.resumo || null, proximos_passos: f.proximos_passos || null };
      return f.id ? patch(`/api/consultoria/encontros/${f.id}`, body) : post("/api/consultoria/encontros", body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["consultoria"] });
      toast.success("Encontro salvo.");
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const apagar = useMutation({
    mutationFn: () => del(`/api/consultoria/encontros/${f.id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["consultoria"] });
      onClose();
    },
  });
  return (
    <Dialog open={!!enc} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{f.id ? "Encontro" : "Registrar encontro"}</DialogTitle>
          <DialogDescription>Visitas, reuniões e treinamentos ficam registrados com o que foi combinado.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label htmlFor="en-t">Título</Label>
            <Input id="en-t" className="mt-1.5" value={f.titulo ?? ""} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ex.: Visita de diagnóstico" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="en-d">Data e hora</Label>
              <Input id="en-d" type="datetime-local" className="mt-1.5" value={f.data ?? ""} onChange={(e) => setF({ ...f, data: e.target.value })} />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={f.tipo} onValueChange={(v) => setF({ ...f, tipo: v as EncontroTipo })}>
                <SelectTrigger className="mt-1.5 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(TIPO_LABEL) as EncontroTipo[]).map((t) => (
                    <SelectItem key={t} value={t}>
                      {TIPO_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="en-c">Consultor</Label>
              <Input id="en-c" className="mt-1.5" value={f.consultor ?? ""} onChange={(e) => setF({ ...f, consultor: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="en-p">Participantes</Label>
              <Input id="en-p" className="mt-1.5" value={f.participantes ?? ""} onChange={(e) => setF({ ...f, participantes: e.target.value })} placeholder="Dono, vendedores" />
            </div>
          </div>
          <div>
            <Label htmlFor="en-r">O que foi visto e conversado</Label>
            <Textarea id="en-r" className="mt-1.5 min-h-[80px]" value={f.resumo ?? ""} onChange={(e) => setF({ ...f, resumo: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="en-n">Próximos passos</Label>
            <Textarea id="en-n" className="mt-1.5 min-h-[64px]" value={f.proximos_passos ?? ""} onChange={(e) => setF({ ...f, proximos_passos: e.target.value })} />
          </div>
        </div>
        <DialogFooter className="sm:justify-between">
          {f.id ? (
            <Button variant="ghost" className="text-sinal" onClick={() => apagar.mutate()}>
              <Trash2 /> Remover
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button onClick={() => salvar.mutate()} disabled={salvar.isPending || (f.titulo ?? "").trim().length < 3 || !f.data}>
              Salvar encontro
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PageSkeleton() {
  return (
    <div className="mx-auto max-w-[1320px] space-y-4">
      <Skeleton className="h-12 w-72" />
      <div className="grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-40 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-96 rounded-2xl" />
    </div>
  );
}
