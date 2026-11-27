import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlarmClock, CarFront, Copy, ExternalLink, FileBadge, Gauge, Megaphone, Plus, Rss, Scale, Trash2, Wallet } from "lucide-react";
import { del, get, patch, post } from "@/lib/api";
import { brl } from "@/lib/format";
import { PageHeader } from "@/components/app/Shell";
import { dateBR, Empty, Field, Kpi, Panel, parseMoney, Pill, today } from "@/components/app/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface Item {
  id: string;
  titulo: string;
  foto: string | null;
  preco: number;
  fipe: number | null;
  vs_fipe_pct: number | null;
  dias: number;
  custo: number;
  status: string;
}
interface Painel {
  total: number;
  valor_estoque: number;
  custo_investido: number;
  idade_media: number;
  parados_60: Item[];
  faixas: { ate_30: number; de_31_60: number; de_61_90: number; acima_90: number };
  fipe: { acima: number; na_media: number; abaixo: number; sem_fipe: number; media_pct: number | null };
  itens: Item[];
}
interface Portais {
  feeds: { xml: string; meta: string };
  veiculos: { id: string; titulo: string; preco: number | null; status: string; anunciar: boolean; fotos: number }[];
}

export default function EstoqueGestao() {
  const q = useQuery({ queryKey: ["estoque", "painel"], queryFn: () => get<Painel>("/api/estoque/painel") });
  const [abrir, setAbrir] = useState<Item | null>(null);
  const [filtro, setFiltro] = useState<"todos" | "60" | "acima" | "abaixo">("todos");
  const d = q.data;
  const lista = useMemo(
    () =>
      (d?.itens ?? []).filter((i) =>
        filtro === "60" ? i.dias > 60 : filtro === "acima" ? (i.vs_fipe_pct ?? 0) > 3 : filtro === "abaixo" ? (i.vs_fipe_pct ?? 0) < -3 : true,
      ),
    [d, filtro],
  );
  const max = d ? Math.max(1, ...Object.values(d.faixas)) : 1;
  return (
    <div>
      <PageHeader title="Painel do estoque" description="Quanto tempo cada carro está parado, preço contra a FIPE, documentos e custos. Daqui saem o lucro por veículo e a NF-e." />
      {!d ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : (
        <Tabs defaultValue="painel">
          <TabsList>
            <TabsTrigger value="painel">Estoque</TabsTrigger>
            <TabsTrigger value="portais">Portais e anúncios</TabsTrigger>
          </TabsList>
          <TabsContent value="painel" className="mt-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi icon={CarFront} label="Veículos em estoque" value={d.total} />
              <Kpi icon={Wallet} label="Valor anunciado" value={brl(d.valor_estoque)} hint={d.custo_investido ? `${brl(d.custo_investido)} investido` : "lance os custos de compra"} tone="verde" />
              <Kpi icon={AlarmClock} label="Idade média" value={`${d.idade_media} dias`} hint={`${d.parados_60.length} parados há mais de 60 dias`} tone={d.parados_60.length ? "vermelho" : "azul"} />
              <Kpi icon={Scale} label="Preço contra a FIPE" value={d.fipe.media_pct != null ? `${d.fipe.media_pct > 0 ? "+" : ""}${d.fipe.media_pct}%` : "—"} hint={`${d.fipe.acima} acima · ${d.fipe.abaixo} abaixo · ${d.fipe.sem_fipe} sem FIPE`} tone="amarelo" />
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_2fr]">
              <Panel title="Tempo no pátio" icon={Gauge}>
                {(
                  [
                    ["Até 30 dias", d.faixas.ate_30, "#3fb37a"],
                    ["31 a 60 dias", d.faixas.de_31_60, "#5b8def"],
                    ["61 a 90 dias", d.faixas.de_61_90, "#f2b705"],
                    ["Mais de 90 dias", d.faixas.acima_90, "#ef5b45"],
                  ] as const
                ).map(([t, n, c]) => (
                  <div key={t} className="mb-3">
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="text-muted-foreground">{t}</span>
                      <span className="num text-white">{n}</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <div className="h-full rounded-full" style={{ width: `${(n / max) * 100}%`, background: c }} />
                    </div>
                  </div>
                ))}
                <p className="mt-4 text-sm text-muted-foreground">Carro parado é margem indo embora. Com 30 dias, revise preço e anúncio; com 60, priorize a venda.</p>
              </Panel>
              <Panel
                title="Veículos"
                icon={CarFront}
                bodyClass="px-0 pb-2"
                actions={
                  <Select value={filtro} onValueChange={(v) => setFiltro(v as typeof filtro)}>
                    <SelectTrigger size="sm" className="w-[180px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos</SelectItem>
                      <SelectItem value="60">Parados há +60 dias</SelectItem>
                      <SelectItem value="acima">Acima da FIPE</SelectItem>
                      <SelectItem value="abaixo">Abaixo da FIPE</SelectItem>
                    </SelectContent>
                  </Select>
                }
              >
                {lista.length === 0 ? (
                  <div className="px-5 pb-4">
                    <Empty icon={CarFront} title="Nenhum veículo neste filtro" />
                  </div>
                ) : (
                  <ul className="divide-y divide-border/60">
                    {lista.map((i) => (
                      <li key={i.id}>
                        <button onClick={() => setAbrir(i)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-white/[0.03]">
                          <span className="size-12 shrink-0 overflow-hidden rounded-lg bg-muted">{i.foto && <img src={i.foto} alt="" className="size-full object-cover" loading="lazy" />}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-white">{i.titulo}</span>
                            <span className="block truncate text-sm text-muted-foreground">
                              {i.preco ? brl(i.preco) : "sem preço (fora do site)"}
                              {i.fipe ? ` · FIPE ${brl(i.fipe)}` : ""}
                              {i.custo ? ` · custo ${brl(i.custo)}` : ""}
                            </span>
                          </span>
                          {i.vs_fipe_pct != null && <Pill tone={i.vs_fipe_pct > 3 ? "amarelo" : i.vs_fipe_pct < -3 ? "verde" : "neutro"}>{`${i.vs_fipe_pct > 0 ? "+" : ""}${i.vs_fipe_pct}% FIPE`}</Pill>}
                          <span className={cn("num w-16 shrink-0 text-right text-sm", i.dias > 60 ? "font-semibold text-[#ffab9c]" : "text-muted-foreground")}>{i.dias} dias</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          </TabsContent>
          <TabsContent value="portais" className="mt-4">
            <PortaisTab />
          </TabsContent>
        </Tabs>
      )}
      {abrir && <GestaoVeiculo item={abrir} onClose={() => setAbrir(null)} />}
    </div>
  );
}

const PORTAIS = [
  { nome: "Webmotors", como: "Pelo programa de integradores da Webmotors (cadastro da loja como anunciante + feed XML)." },
  { nome: "OLX Autos", como: "Pelo plano profissional da OLX com importação de estoque por feed." },
  { nome: "iCarros", como: "Pelo plano lojista do iCarros, importando o feed XML." },
  { nome: "Mobiauto", como: "Pelo plano lojista da Mobiauto, importando o feed XML." },
  { nome: "Mercado Livre", como: "Pela integração de anúncios de veículos do Mercado Livre (conta da loja)." },
  { nome: "Facebook e Instagram", como: "Catálogo automotivo no Gerenciador de Comércio da Meta, apontando para o feed do catálogo." },
];

function PortaisTab() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["portais"], queryFn: () => get<Portais>("/api/portais") });
  const toggle = useMutation({
    mutationFn: (v: { id: string; anunciar: boolean }) => patch(`/api/veiculos/${encodeURIComponent(v.id)}/documentos`, { anunciar_portais: v.anunciar }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["portais"] }),
  });
  const copiar = (t: string) => navigator.clipboard.writeText(t).then(() => toast.success("Link copiado."));
  const d = q.data;
  if (!d) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
      <div className="grid content-start gap-5">
        <Panel title="Links do estoque para os portais" icon={Rss}>
          <p className="-mt-1 mb-3 text-sm text-muted-foreground">Um cadastro só. Os portais e o catálogo da Meta leem estes links e se atualizam sozinhos: preço novo muda lá, carro vendido sai.</p>
          {(
            [
              ["Feed XML (portais)", d.feeds.xml],
              ["Catálogo da Meta (Facebook e Instagram)", d.feeds.meta],
            ] as const
          ).map(([t, u]) => (
            <div key={u} className="mb-2 rounded-xl border border-border p-3">
              <p className="text-sm font-medium text-white">{t}</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-white/[0.04] px-2 py-1 text-xs text-muted-foreground">{u}</code>
                <Button size="icon-sm" variant="ghost" aria-label="Copiar link" onClick={() => copiar(u)}>
                  <Copy />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label="Abrir" onClick={() => window.open(u, "_blank", "noopener")}>
                  <ExternalLink />
                </Button>
              </div>
            </div>
          ))}
        </Panel>
        <Panel title="Onde ligar" icon={Megaphone}>
          <ul className="grid gap-2">
            {PORTAIS.map((p) => (
              <li key={p.nome} className="rounded-xl border border-border px-4 py-3">
                <p className="font-medium text-white">{p.nome}</p>
                <p className="text-sm text-muted-foreground">{p.como}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Cada portal libera a importação no contrato da loja com ele. A ArranqueIA entrega o estoque no formato do feed; a equipe ajuda a ligar.</p>
        </Panel>
      </div>
      <Panel title="O que vai para os portais" bodyClass="px-0 pb-2">
        <ul className="divide-y divide-border/60">
          {d.veiculos.map((v) => (
            <li key={v.id} className="flex items-center gap-3 px-5 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-white">{v.titulo}</span>
                <span className="block text-sm text-muted-foreground">
                  {brl(v.preco)} · {v.fotos} fotos
                  {!v.preco ? " · sem preço, não vai" : v.status !== "disponivel" ? " · reservado, não vai" : ""}
                </span>
              </span>
              <Switch checked={v.anunciar} onCheckedChange={(b) => toggle.mutate({ id: v.id, anunciar: b })} aria-label={`Anunciar ${v.titulo}`} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

interface Gestao {
  placa: string | null;
  chassi: string | null;
  renavam: string | null;
  entrada_em: string | null;
  anunciar_portais: boolean;
  custos: { id: number; tipo: string; descricao: string | null; valor: number; data: string; lancamento_id: number | null }[];
  custo_total: number | null;
  tipos: { id: string; label: string }[];
  url_site: string;
}

function GestaoVeiculo({ item, onClose }: { item: Item; onClose: () => void }) {
  const qc = useQueryClient();
  const url = `/api/veiculos/${encodeURIComponent(item.id)}`;
  const q = useQuery({ queryKey: ["gestao", item.id], queryFn: () => get<Gestao>(`${url}/gestao`) });
  const [doc, setDoc] = useState({ placa: "", chassi: "", renavam: "", entrada_em: "" });
  const [novo, setNovo] = useState({ tipo: "compra", descricao: "", valor: "", data: today(), lancar: true, pago: false });
  useEffect(() => {
    if (q.data) setDoc({ placa: q.data.placa ?? "", chassi: q.data.chassi ?? "", renavam: q.data.renavam ?? "", entrada_em: q.data.entrada_em ?? "" });
  }, [q.data]);
  const inval = () => {
    qc.invalidateQueries({ queryKey: ["gestao", item.id] });
    qc.invalidateQueries({ queryKey: ["estoque"] });
    qc.invalidateQueries({ queryKey: ["financeiro"] });
  };
  const saveDoc = useMutation({
    mutationFn: () => patch(`${url}/documentos`, { placa: doc.placa || null, chassi: doc.chassi || null, renavam: doc.renavam || null, entrada_em: doc.entrada_em || null }),
    onSuccess: () => (inval(), toast.success("Documentos salvos.")),
    onError: (e: Error) => toast.error(e.message),
  });
  const addCusto = useMutation({
    mutationFn: () => post(`${url}/custos`, { ...novo, valor: parseMoney(novo.valor) }),
    onSuccess: () => {
      inval();
      setNovo({ ...novo, descricao: "", valor: "" });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const rmCusto = useMutation({ mutationFn: (id: number) => del(`/api/custos/${id}`), onSuccess: inval });
  const g = q.data;
  const lucro = item.preco - (g?.custo_total ?? 0);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item.titulo}</DialogTitle>
          <DialogDescription>
            {item.dias} dias no estoque · anunciado por {brl(item.preco)}
            {g && (
              <>
                {" · "}
                <a href={g.url_site} target="_blank" rel="noopener" className="text-placa hover:underline">
                  ver no site
                </a>
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        {!g ? (
          <Skeleton className="h-40" />
        ) : (
          <>
            <section className="grid gap-3 sm:grid-cols-4">
              <h3 className="flex items-center gap-2 font-medium text-white sm:col-span-4">
                <FileBadge className="size-4" /> Documentos (vão na NF-e e no contrato)
              </h3>
              <Field label="Placa" htmlFor="g-placa">
                <Input id="g-placa" value={doc.placa} onChange={(e) => setDoc({ ...doc, placa: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Renavam" htmlFor="g-ren">
                <Input id="g-ren" inputMode="numeric" value={doc.renavam} onChange={(e) => setDoc({ ...doc, renavam: e.target.value })} />
              </Field>
              <Field label="Chassi" htmlFor="g-chassi" className="sm:col-span-2">
                <Input id="g-chassi" value={doc.chassi} onChange={(e) => setDoc({ ...doc, chassi: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Entrou no estoque em" htmlFor="g-ent" className="sm:col-span-2">
                <Input id="g-ent" type="date" value={doc.entrada_em} onChange={(e) => setDoc({ ...doc, entrada_em: e.target.value })} />
              </Field>
              <div className="flex items-end sm:col-span-2">
                <Button variant="outline" onClick={() => saveDoc.mutate()} disabled={saveDoc.isPending}>
                  Salvar documentos
                </Button>
              </div>
            </section>
            <section className="mt-3">
              <div className="mb-2 flex items-end justify-between">
                <h3 className="flex items-center gap-2 font-medium text-white">
                  <Wallet className="size-4" /> Custos do carro
                </h3>
                <p className="text-sm text-muted-foreground">
                  Total {brl(g.custo_total)} · lucro esperado <span className={lucro >= 0 ? "text-[#9fe3bf]" : "text-[#ffab9c]"}>{g.custo_total ? brl(lucro) : "—"}</span>
                </p>
              </div>
              {g.custos.length > 0 ? (
                <ul className="mb-3 divide-y divide-border/60 rounded-xl border border-border">
                  {g.custos.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <span className="w-28 shrink-0 text-white">{g.tipos.find((t) => t.id === c.tipo)?.label ?? c.tipo}</span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {c.descricao ?? ""} · {dateBR(c.data)}
                        {c.lancamento_id ? " · no financeiro" : ""}
                      </span>
                      <span className="num text-white">{brl(c.valor)}</span>
                      <Button size="icon-sm" variant="ghost" aria-label="Remover custo" onClick={() => rmCusto.mutate(c.id)}>
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-3 text-sm text-muted-foreground">Sem custos lançados. Comece pelo valor de compra.</p>
              )}
              <div className="grid gap-2 rounded-xl bg-white/[0.03] p-3 sm:grid-cols-6">
                <Select value={novo.tipo} onValueChange={(v) => setNovo({ ...novo, tipo: v })}>
                  <SelectTrigger className="w-full sm:col-span-2" aria-label="Tipo de custo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {g.tipos.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input className="sm:col-span-2" aria-label="Descrição" placeholder="Descrição" value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} />
                <Input className="sm:col-span-2" aria-label="Valor" inputMode="decimal" placeholder="Valor R$" value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} />
                <Input className="sm:col-span-2" type="date" aria-label="Data" value={novo.data} onChange={(e) => setNovo({ ...novo, data: e.target.value })} />
                <label className="flex items-center gap-2 text-sm text-muted-foreground sm:col-span-2">
                  <Switch checked={novo.lancar} onCheckedChange={(b) => setNovo({ ...novo, lancar: b })} /> Lançar no financeiro
                </label>
                <label className="flex items-center gap-2 text-sm text-muted-foreground sm:col-span-1">
                  <Switch checked={novo.pago} onCheckedChange={(b) => setNovo({ ...novo, pago: b })} disabled={!novo.lancar} /> Pago
                </label>
                <Button className="sm:col-span-1" onClick={() => addCusto.mutate()} disabled={!parseMoney(novo.valor) || addCusto.isPending}>
                  <Plus /> Lançar
                </Button>
              </div>
            </section>
          </>
        )}
        <DialogFooter>
          <Button variant="outline" asChild>
            <Link to="/vendas">Registrar a venda</Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
