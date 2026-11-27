import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Bot, Clock3, Coffee, Globe, Hand, LogIn, LogOut, Settings2, Timer, UserCheck, Users } from "lucide-react";
import { get, post, put } from "@/lib/api";
import { contactName, phone, ago } from "@/lib/format";
import { PageHeader, useMe } from "@/components/app/Shell";
import { Empty, Field, Kpi, Panel, Pill } from "@/components/app/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type Status = "disponivel" | "pausa" | "fora";
interface Linha {
  user_id: number;
  nome: string;
  role: string;
  status: Status;
  posicao: number | null;
  vez_desde: string | null;
  status_desde: string | null;
  hoje: { recebidos: number; aceitos: number; perdidos: number; tempo_medio_min: number | null };
}
interface Pendente {
  id: number;
  contact_id: number;
  user_id: number | null;
  vendedor: string | null;
  origem: string;
  motivo: string | null;
  resumo: string | null;
  status: "aguardando" | "sem_vendedor";
  tentativa: number;
  criado_em: string;
  prazo_em: string | null;
  nome: string | null;
  nome_perfil: string | null;
  wa_id: string;
  temperatura: string | null;
}
interface FilaCfg {
  ativa: boolean;
  prazo_aceite_min: number;
  repassar_automatico: boolean;
  max_repasses: number;
  penalizar_quem_perde: boolean;
}
interface Data {
  config: FilaCfg;
  quadro: Linha[];
  pendentes: Pendente[];
  historico: (Pendente & { status: string; aceito_em: string | null; encerrado_em: string | null })[];
  resumo: { hoje: number; aceitos: number; repassados: number; tempo_medio_min: number | null; aguardando: number };
  eu: number;
}

const STATUS: Record<Status, { t: string; tone: "verde" | "amarelo" | "neutro" }> = {
  disponivel: { t: "Na fila", tone: "verde" },
  pausa: { t: "Em pausa", tone: "amarelo" },
  fora: { t: "Fora da loja", tone: "neutro" },
};
const ORIGEM: Record<string, { t: string; icon: typeof Bot }> = {
  ia: { t: "Qualificado pela IA", icon: Bot },
  site: { t: "Formulário do site", icon: Globe },
  repasse: { t: "Repassado", icon: Hand },
  gerente: { t: "Enviado pelo gerente", icon: UserCheck },
};
const HIST: Record<string, { t: string; tone: "verde" | "amarelo" | "vermelho" | "neutro" | "azul" }> = {
  aceito: { t: "Assumido", tone: "verde" },
  encerrado: { t: "Encerrado", tone: "neutro" },
  repassado: { t: "Perdeu o prazo", tone: "vermelho" },
  aguardando: { t: "Aguardando", tone: "amarelo" },
  sem_vendedor: { t: "Sem vendedor", tone: "vermelho" },
};

function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setN(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return n;
}

function Countdown({ ate }: { ate: string | null }) {
  const now = useNow();
  if (!ate) return null;
  const s = Math.round((Date.parse(ate) - now) / 1000);
  const late = s <= 0;
  const mm = Math.floor(Math.abs(s) / 60);
  const ss = String(Math.abs(s) % 60).padStart(2, "0");
  return (
    <span className={cn("num inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-semibold", late ? "bg-sinal/15 text-[#ffab9c]" : s < 60 ? "bg-faixa/15 text-[#ffd860]" : "bg-white/[0.06] text-white")}>
      <Timer className="size-3.5" />
      {late ? "repassando…" : `${mm}:${ss}`}
    </span>
  );
}

export default function Fila() {
  const qc = useQueryClient();
  const me = useMe();
  const manager = me?.usuario.role !== "vendedor";
  const q = useQuery({ queryKey: ["fila"], queryFn: () => get<Data>("/api/fila"), refetchInterval: 20_000 });
  const [params, setParams] = useSearchParams();
  const [cfgOpen, setCfgOpen] = useState(false);
  const inval = () => qc.invalidateQueries({ queryKey: ["fila"] });

  const status = useMutation({
    mutationFn: (b: { status: Status; user_id?: number }) => post("/api/fila/status", b),
    onSuccess: inval,
    onError: (e: Error) => toast.error(e.message),
  });
  const assumir = useMutation({
    mutationFn: (id: number) => post<{ contact_id: number }>(`/api/fila/${id}/assumir`),
    onSuccess: (r) => {
      inval();
      toast.success("Lead é seu. Chame o cliente agora.", { action: { label: "Abrir conversa", onClick: () => (window.location.href = `/painel/conversas/${r.contact_id}`) } });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const repassar = useMutation({
    mutationFn: (id: number) => post<{ vendedor: string | null }>(`/api/fila/${id}/repassar`),
    onSuccess: (r) => {
      inval();
      toast.success(r.vendedor ? `Passou para ${r.vendedor}.` : "Ninguém disponível: o lead fica esperando o próximo que entrar na fila.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const atribuir = useMutation({
    mutationFn: (b: { id: number; user_id: number }) => post(`/api/fila/${b.id}/atribuir`, { user_id: b.user_id }),
    onSuccess: () => (inval(), toast.success("Lead enviado.")),
    onError: (e: Error) => toast.error(e.message),
  });
  const ordem = useMutation({ mutationFn: (ids: number[]) => post("/api/fila/ordem", { ordem: ids }), onSuccess: inval });

  // link "Assumir" que chega no WhatsApp do vendedor
  const done = useRef(false);
  useEffect(() => {
    const id = Number(params.get("assumir"));
    if (id && !done.current) {
      done.current = true;
      assumir.mutate(id);
      params.delete("assumir");
      setParams(params, { replace: true });
    }
  }, [params, setParams, assumir]);

  const d = q.data;
  const eu = d?.quadro.find((l) => l.user_id === d.eu);
  const naFila = d?.quadro.filter((l) => l.status === "disponivel") ?? [];

  const mover = (uid: number, dir: -1 | 1) => {
    const ids = naFila.map((l) => l.user_id);
    const i = ids.indexOf(uid);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    ordem.mutate(ids);
  };

  return (
    <div>
      <PageHeader
        title="Fila de atendimento"
        description="A IA atende, qualifica e entrega o lead para o vendedor da vez. Se ele não assumir no prazo, o lead passa para o próximo."
        actions={
          manager && (
            <Button variant="outline" onClick={() => setCfgOpen(true)}>
              <Settings2 /> Regras da fila
            </Button>
          )
        }
      />

      {!d ? (
        <div className="grid gap-4 md:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
      ) : (
        <>
          {!d.config.ativa && (
            <p className="mb-4 rounded-xl border border-faixa/40 bg-faixa/10 px-4 py-3 text-sm text-[#ffd860]">
              A fila está desligada: os leads vão em rodízio simples, sem prazo para assumir.{manager && " Ligue em Regras da fila."}
            </p>
          )}

          {eu && (
            <section className="glow-card lit mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
              <div>
                <p className="text-sm text-muted-foreground">Seu status</p>
                <p className="mt-1 text-2xl font-semibold text-white">
                  {eu.status === "disponivel" ? (eu.posicao === 1 ? "Você é o próximo da vez" : `Você é o ${eu.posicao}º da fila`) : STATUS[eu.status].t}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Hoje: {eu.hoje.recebidos} recebidos, {eu.hoje.aceitos} assumidos{eu.hoje.perdidos ? `, ${eu.hoje.perdidos} perdidos no prazo` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant={eu.status === "disponivel" ? "default" : "outline"} onClick={() => status.mutate({ status: "disponivel" })} disabled={eu.status === "disponivel"}>
                  <LogIn /> Entrar na fila
                </Button>
                <Button variant="outline" onClick={() => status.mutate({ status: "pausa" })} disabled={eu.status !== "disponivel"}>
                  <Coffee /> Pausa
                </Button>
                <Button variant="outline" onClick={() => status.mutate({ status: "fora" })} disabled={eu.status === "fora"}>
                  <LogOut /> Sair
                </Button>
              </div>
            </section>
          )}

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi icon={Users} label="Na fila agora" value={naFila.length} hint={`${d.quadro.filter((l) => l.status === "pausa").length} em pausa`} />
            <Kpi icon={Hand} label="Esperando vendedor" value={d.resumo.aguardando} tone={d.resumo.aguardando ? "amarelo" : "azul"} />
            <Kpi icon={Clock3} label="Tempo médio para assumir" value={d.resumo.tempo_medio_min != null ? `${d.resumo.tempo_medio_min.toLocaleString("pt-BR")} min` : "—"} hint="hoje" tone="verde" />
            <Kpi icon={UserCheck} label="Leads distribuídos hoje" value={d.resumo.hoje} hint={d.resumo.repassados === 1 ? "1 repassado por prazo" : `${d.resumo.repassados} repassados por prazo`} />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <Panel title="Leads esperando" icon={Hand} tone="amarelo" bodyClass="px-3 pb-3">
              {d.pendentes.length === 0 ? (
                <div className="px-2 pb-2">
                  <Empty icon={UserCheck} title="Nenhum lead esperando">
                    Quando a IA qualificar um cliente ou chegar contato do site, ele aparece aqui para o vendedor da vez assumir.
                  </Empty>
                </div>
              ) : (
                <ul className="space-y-2">
                  {d.pendentes.map((p) => {
                    const O = ORIGEM[p.origem] ?? ORIGEM.ia;
                    const meu = p.user_id === d.eu;
                    return (
                      <li key={p.id} className={cn("rounded-xl border px-4 py-3", meu ? "border-faixa/50 bg-faixa/[0.06]" : "border-border bg-white/[0.02]")}>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <Link to={`/conversas/${p.contact_id}`} className="font-medium text-white hover:underline">
                              {contactName(p)}
                            </Link>
                            <span className="ml-2 text-sm text-muted-foreground">{phone(p.wa_id)}</span>
                            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                              <span className="inline-flex items-center gap-1">
                                <O.icon className="size-3.5" /> {O.t}
                              </span>
                              {p.tentativa > 1 && <Pill tone="vermelho">{p.tentativa}ª tentativa</Pill>}
                              <span>· {ago(p.criado_em)}</span>
                            </p>
                            {p.resumo && <p className="mt-1.5 text-[15px] text-white/90">{p.resumo}</p>}
                          </div>
                          {p.status === "aguardando" && <Countdown ate={p.prazo_em} />}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <span className="mr-auto text-sm text-muted-foreground">
                            {p.status === "sem_vendedor" ? "Ninguém na fila. O primeiro que entrar recebe." : meu ? "Você é o vendedor da vez" : `Com ${p.vendedor}`}
                          </span>
                          {(meu || p.status === "sem_vendedor" || manager) && (
                            <Button size="sm" onClick={() => assumir.mutate(p.id)} disabled={assumir.isPending}>
                              <UserCheck /> {meu || p.status === "sem_vendedor" ? "Assumir" : "Assumir por ele"}
                            </Button>
                          )}
                          {(meu || manager) && p.status === "aguardando" && (
                            <Button size="sm" variant="outline" onClick={() => repassar.mutate(p.id)}>
                              Passar para o próximo
                            </Button>
                          )}
                          {manager && (
                            <Select onValueChange={(v) => atribuir.mutate({ id: p.id, user_id: Number(v) })}>
                              <SelectTrigger size="sm" className="w-[170px]">
                                <SelectValue placeholder="Enviar para…" />
                              </SelectTrigger>
                              <SelectContent>
                                {d.quadro.map((l) => (
                                  <SelectItem key={l.user_id} value={String(l.user_id)}>
                                    {l.nome}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel title="Ordem da fila" icon={Users} bodyClass="px-3 pb-3">
              <ol className="space-y-1.5">
                {d.quadro.map((l) => (
                  <li key={l.user_id} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5", l.status === "disponivel" ? "bg-white/[0.03]" : "opacity-70")}>
                    <span className={cn("num grid size-8 shrink-0 place-items-center rounded-lg text-sm font-semibold", l.posicao === 1 ? "bg-faixa text-asfalto" : "bg-muted text-white")}>{l.posicao ?? "–"}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-white">
                        {l.nome}
                        {l.user_id === d.eu && <span className="text-muted-foreground"> (você)</span>}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {l.hoje.recebidos} hoje{l.hoje.tempo_medio_min != null ? ` · assume em ${l.hoje.tempo_medio_min.toLocaleString("pt-BR")} min` : ""}
                        {l.status !== "fora" && l.status_desde ? ` · ${STATUS[l.status].t.toLowerCase()} ${ago(l.status_desde)}` : ""}
                      </span>
                    </span>
                    {manager ? (
                      <>
                        {l.status === "disponivel" && (
                          <span className="flex">
                            <Button size="icon-sm" variant="ghost" aria-label={`Subir ${l.nome}`} onClick={() => mover(l.user_id, -1)} disabled={l.posicao === 1}>
                              <ArrowUp />
                            </Button>
                            <Button size="icon-sm" variant="ghost" aria-label={`Descer ${l.nome}`} onClick={() => mover(l.user_id, 1)} disabled={l.posicao === naFila.length}>
                              <ArrowDown />
                            </Button>
                          </span>
                        )}
                        <Select value={l.status} onValueChange={(v) => status.mutate({ status: v as Status, user_id: l.user_id })}>
                          <SelectTrigger size="sm" className="w-[124px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(Object.keys(STATUS) as Status[]).map((s) => (
                              <SelectItem key={s} value={s}>
                                {STATUS[s].t}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </>
                    ) : (
                      <Pill tone={STATUS[l.status].tone}>{STATUS[l.status].t}</Pill>
                    )}
                  </li>
                ))}
                {d.quadro.length === 0 && <Empty icon={Users} title="Nenhum vendedor cadastrado">Cadastre o time em Equipe.</Empty>}
              </ol>
            </Panel>
          </div>

          <Panel title="Últimas distribuições" className="mt-5" bodyClass="px-0 pb-2">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="px-5 py-2 font-medium">Cliente</th>
                    <th className="px-3 py-2 font-medium">Origem</th>
                    <th className="px-3 py-2 font-medium">Vendedor</th>
                    <th className="px-3 py-2 font-medium">Situação</th>
                    <th className="px-5 py-2 text-right font-medium">Assumiu em</th>
                  </tr>
                </thead>
                <tbody>
                  {d.historico.slice(0, 15).map((h) => (
                    <tr key={h.id} className="border-b border-border/60 last:border-0">
                      <td className="px-5 py-2.5">
                        <Link to={`/conversas/${h.contact_id}`} className="text-white hover:underline">
                          {contactName(h)}
                        </Link>
                        <span className="ml-2 text-muted-foreground">{ago(h.criado_em)}</span>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">{(ORIGEM[h.origem] ?? ORIGEM.ia).t}</td>
                      <td className="px-3 py-2.5 text-white">{h.vendedor ?? "—"}</td>
                      <td className="px-3 py-2.5">
                        <Pill tone={(HIST[h.status] ?? HIST.encerrado).tone}>{(HIST[h.status] ?? HIST.encerrado).t}</Pill>
                      </td>
                      <td className="num px-5 py-2.5 text-right text-muted-foreground">
                        {h.aceito_em ? `${(Math.max(0, Math.round((Date.parse(h.aceito_em) - Date.parse(h.criado_em)) / 6000) / 10)).toLocaleString("pt-BR")} min` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {d.historico.length === 0 && <p className="px-5 py-6 text-muted-foreground">Ainda não houve distribuição.</p>}
            </div>
          </Panel>
        </>
      )}

      {d && manager && <ConfigDialog open={cfgOpen} onOpenChange={setCfgOpen} cfg={d.config} onSaved={inval} />}
    </div>
  );
}

function ConfigDialog({ open, onOpenChange, cfg, onSaved }: { open: boolean; onOpenChange: (b: boolean) => void; cfg: FilaCfg; onSaved: () => void }) {
  const [f, setF] = useState(cfg);
  useEffect(() => setF(cfg), [cfg, open]);
  const save = useMutation({
    mutationFn: () => put("/api/fila/config", f),
    onSuccess: () => {
      onSaved();
      onOpenChange(false);
      toast.success("Regras da fila salvas.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const row = (label: string, desc: string, k: "ativa" | "repassar_automatico" | "penalizar_quem_perde") => (
    <label className="flex items-start justify-between gap-4 rounded-xl border border-border p-3">
      <span>
        <span className="block font-medium text-white">{label}</span>
        <span className="block text-sm text-muted-foreground">{desc}</span>
      </span>
      <Switch checked={f[k]} onCheckedChange={(v) => setF({ ...f, [k]: v })} />
    </label>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Regras da fila</DialogTitle>
          <DialogDescription>Como os leads qualificados pela IA e os contatos do site chegam ao time.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {row("Fila da vez ligada", "Lead vai para o vendedor disponível há mais tempo sem receber.", "ativa")}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Prazo para assumir (min)" htmlFor="prazo">
              <Input id="prazo" type="number" min={1} max={120} value={f.prazo_aceite_min} onChange={(e) => setF({ ...f, prazo_aceite_min: Number(e.target.value) })} />
            </Field>
            <Field label="Repasses antes do gerente" htmlFor="rep">
              <Input id="rep" type="number" min={1} max={10} value={f.max_repasses} onChange={(e) => setF({ ...f, max_repasses: Number(e.target.value) })} />
            </Field>
          </div>
          {row("Repassar sozinho", "Quando o prazo vence, o lead vai para o próximo da fila.", "repassar_automatico")}
          {row("Quem perde o prazo vai para o fim", "Evita vendedor segurando o lugar na fila sem atender.", "penalizar_quem_perde")}
        </div>
        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            Salvar regras
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
