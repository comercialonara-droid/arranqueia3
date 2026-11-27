import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowDownCircle, ArrowUpCircle, Banknote, Check, FileUp, Landmark, Plus, Scale, Trash2, TrendingUp, Wallet } from "lucide-react";
import { del, get, post, put, upload } from "@/lib/api";
import { brl } from "@/lib/format";
import { PageHeader } from "@/components/app/Shell";
import { dateBR, Empty, Field, Kpi, mesLabel, Panel, parseMoney, Pill, today } from "@/components/app/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface Cat {
  id: string;
  label: string;
}
interface Fin {
  resumo: { a_receber: number; a_pagar: number; atrasado_receber: number; atrasado_pagar: number; saldo_realizado: number; saldo_mes: number };
  fluxo: { mes: string; entradas: number; saidas: number; previsto_entradas: number; previsto_saidas: number; saldo: number }[];
  dre: {
    mes: string;
    veiculos_vendidos: number;
    receita_vendas: number;
    outras_receitas: { label: string; valor: number }[];
    receita_bruta: number;
    custo_veiculos: number;
    lucro_bruto: number;
    comissoes: number;
    despesas: { label: string; valor: number }[];
    total_despesas: number;
    resultado: number;
    margem_pct: number | null;
  };
  categorias: { receita: Cat[]; despesa: Cat[] };
}
interface Lanc {
  id: number;
  tipo: "receita" | "despesa";
  categoria: string;
  descricao: string;
  valor: number;
  vencimento: string;
  pago_em: string | null;
  vehicle_id: string | null;
  fitid: string | null;
}
interface Lucro {
  id: string;
  titulo: string;
  placa: string | null;
  status: string;
  dias: number | null;
  custos: { compra: number; preparacao: number; despachante: number; comissao: number; outros: number; total: number };
  receita: number;
  realizado: boolean;
  lucro: number;
  margem_pct: number | null;
  sem_custo: boolean;
}
interface Tr {
  fitid: string;
  data: string;
  valor: number;
  descricao: string;
  situacao: "conciliado" | "sugerido" | "sem_par";
  lancamento_id: number | null;
  lancamento?: Lanc;
}

const mesAtual = () => today().slice(0, 7);
const ultimosMeses = (n = 12) => {
  const d = new Date();
  return Array.from({ length: n }, (_, i) => {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 15);
    return x.toISOString().slice(0, 7);
  });
};

export default function Financeiro() {
  const [mes, setMes] = useState(mesAtual());
  const q = useQuery({ queryKey: ["financeiro", mes], queryFn: () => get<Fin>(`/api/financeiro?mes=${mes}`) });
  const d = q.data;
  return (
    <div>
      <PageHeader title="Financeiro" description="Contas a pagar e a receber, lucro de cada carro, fluxo de caixa, DRE do mês e conciliação com o extrato do banco." />
      {!d ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi icon={Wallet} label="Caixa do mês" value={brl(d.resumo.saldo_mes)} hint="o que entrou menos o que saiu, já pago" tone={d.resumo.saldo_mes >= 0 ? "verde" : "vermelho"} />
            <Kpi icon={ArrowDownCircle} label="A receber" value={brl(d.resumo.a_receber)} hint={d.resumo.atrasado_receber ? `${brl(d.resumo.atrasado_receber)} atrasado` : "nada atrasado"} />
            <Kpi icon={ArrowUpCircle} label="A pagar" value={brl(d.resumo.a_pagar)} hint={d.resumo.atrasado_pagar ? `${brl(d.resumo.atrasado_pagar)} atrasado` : "nada atrasado"} tone={d.resumo.atrasado_pagar ? "vermelho" : "amarelo"} />
            <Kpi icon={TrendingUp} label={`Resultado de ${mesLabel(d.dre.mes)}`} value={brl(d.dre.resultado)} hint={d.dre.margem_pct != null ? `margem de ${d.dre.margem_pct}%` : undefined} tone={d.dre.resultado >= 0 ? "verde" : "vermelho"} />
          </div>
          <Tabs defaultValue="resumo" className="mt-5">
            <TabsList className="flex-wrap">
              <TabsTrigger value="resumo">Resumo e DRE</TabsTrigger>
              <TabsTrigger value="contas">Contas</TabsTrigger>
              <TabsTrigger value="lucro">Lucro por veículo</TabsTrigger>
              <TabsTrigger value="conciliacao">Conciliação</TabsTrigger>
            </TabsList>
            <TabsContent value="resumo" className="mt-4">
              <Resumo d={d} mes={mes} setMes={setMes} />
            </TabsContent>
            <TabsContent value="contas" className="mt-4">
              <Contas cats={d.categorias} />
            </TabsContent>
            <TabsContent value="lucro" className="mt-4">
              <LucroVeiculos />
            </TabsContent>
            <TabsContent value="conciliacao" className="mt-4">
              <Conciliacao cats={d.categorias} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

function Resumo({ d, mes, setMes }: { d: Fin; mes: string; setMes: (m: string) => void }) {
  const dados = d.fluxo.map((f) => ({ mes: mesLabel(f.mes), Entradas: f.entradas + f.previsto_entradas, Saídas: f.saidas + f.previsto_saidas }));
  const r = d.dre;
  const linha = (t: string, v: number, o: { strong?: boolean; neg?: boolean; sub?: boolean } = {}) => (
    <div className={cn("flex items-center justify-between gap-3 py-2", o.strong ? "border-t border-border text-white" : "text-muted-foreground", o.sub && "pl-4 text-sm")}>
      <span className={cn(o.strong && "font-semibold")}>{t}</span>
      <span className={cn("num", o.strong && "text-lg font-semibold", o.neg && "text-[#ffab9c]")}>{o.neg && v ? `− ${brl(v)}` : brl(v)}</span>
    </div>
  );
  return (
    <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
      <Panel title="Fluxo de caixa" icon={Banknote}>
        <p className="-mt-1 mb-3 text-sm text-muted-foreground">Entradas e saídas por mês, pagas e previstas.</p>
        <div className="h-72">
          <ResponsiveContainer>
            <BarChart data={dados} barGap={4}>
              <CartesianGrid vertical={false} stroke="#26313d" />
              <XAxis dataKey="mes" tickLine={false} axisLine={false} tick={{ fill: "#8fa0b2", fontSize: 12 }} />
              <YAxis tickLine={false} axisLine={false} width={64} tick={{ fill: "#8fa0b2", fontSize: 12 }} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)} mil` : String(v))} />
              <Tooltip cursor={{ fill: "rgba(255,255,255,.04)" }} contentStyle={{ background: "#141c25", border: "1px solid #26313d", borderRadius: 12 }} formatter={(v) => brl(Number(v))} />
              <Bar dataKey="Entradas" fill="#3fb37a" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Saídas" fill="#ef8b45" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      <Panel
        title="DRE do mês"
        icon={Scale}
        tone="verde"
        actions={
          <Select value={mes} onValueChange={setMes}>
            <SelectTrigger size="sm" className="w-[120px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ultimosMeses().map((m) => (
                <SelectItem key={m} value={m}>
                  {mesLabel(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      >
        {linha(`Venda de veículos (${r.veiculos_vendidos})`, r.receita_vendas)}
        {r.outras_receitas.map((o) => linha(o.label, o.valor, { sub: true }))}
        {linha("Receita bruta", r.receita_bruta, { strong: true })}
        {linha("Custo dos veículos vendidos", r.custo_veiculos, { neg: true })}
        {linha("Lucro bruto", r.lucro_bruto, { strong: true })}
        {linha("Comissões", r.comissoes, { neg: true })}
        {r.despesas.map((o) => linha(o.label, o.valor, { neg: true, sub: true }))}
        {linha("Resultado do mês", r.resultado, { strong: true })}
        <p className="mt-2 text-xs text-muted-foreground">Custo dos veículos = compra, preparação e despachante dos carros vendidos no mês.</p>
      </Panel>
    </div>
  );
}

function Contas({ cats }: { cats: Fin["categorias"] }) {
  const qc = useQueryClient();
  const [tipo, setTipo] = useState("todos");
  const [status, setStatus] = useState("aberto");
  const [novo, setNovo] = useState(false);
  const qs = new URLSearchParams({ ...(tipo !== "todos" ? { tipo } : {}), ...(status !== "todos" ? { status } : {}) }).toString();
  const q = useQuery({ queryKey: ["financeiro", "lanc", tipo, status], queryFn: () => get<Lanc[]>(`/api/financeiro/lancamentos?${qs}`) });
  const label = (id: string) => [...cats.receita, ...cats.despesa].find((c) => c.id === id)?.label ?? id;
  const inval = () => qc.invalidateQueries({ queryKey: ["financeiro"] });
  const pagar = useMutation({ mutationFn: (l: Lanc) => put(`/api/financeiro/lancamentos/${l.id}`, { pago_em: l.pago_em ? null : today() }), onSuccess: inval });
  const remover = useMutation({ mutationFn: (id: number) => del(`/api/financeiro/lancamentos/${id}`), onSuccess: () => (inval(), toast.success("Lançamento apagado.")) });
  const h = today();
  return (
    <Panel
      title="Contas a pagar e a receber"
      icon={Landmark}
      bodyClass="px-0 pb-2"
      actions={
        <>
          <Select value={tipo} onValueChange={setTipo}>
            <SelectTrigger size="sm" className="w-[130px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Tudo</SelectItem>
              <SelectItem value="receita">A receber</SelectItem>
              <SelectItem value="despesa">A pagar</SelectItem>
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger size="sm" className="w-[130px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="aberto">Em aberto</SelectItem>
              <SelectItem value="atrasado">Atrasadas</SelectItem>
              <SelectItem value="pago">Pagas</SelectItem>
              <SelectItem value="todos">Todas</SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" onClick={() => setNovo(true)}>
            <Plus /> Lançamento
          </Button>
        </>
      }
    >
      {!q.data ? (
        <Skeleton className="mx-5 h-40" />
      ) : q.data.length === 0 ? (
        <div className="px-5 pb-4">
          <Empty icon={Landmark} title="Nada por aqui">
            As vendas e os custos dos carros entram sozinhos. Lance aqui aluguel, salários e outras contas da loja.
          </Empty>
        </div>
      ) : (
        <ul className="divide-y divide-border/60">
          {q.data.map((l) => {
            const atrasado = !l.pago_em && l.vencimento < h;
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5">
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", l.tipo === "receita" ? "bg-verde/15 text-[#9fe3bf]" : "bg-[#ef8b45]/15 text-[#ffc398]")}>
                  {l.tipo === "receita" ? <ArrowDownCircle className="size-4" /> : <ArrowUpCircle className="size-4" />}
                </span>
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate text-white">{l.descricao}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {label(l.categoria)} · vence {dateBR(l.vencimento)}
                    {l.pago_em ? ` · pago em ${dateBR(l.pago_em)}` : ""}
                    {l.fitid ? " · conciliado" : ""}
                  </p>
                </div>
                {atrasado && <Pill tone="vermelho">Atrasada</Pill>}
                <span className={cn("num w-28 text-right font-semibold", l.tipo === "receita" ? "text-[#9fe3bf]" : "text-white")}>{brl(l.valor)}</span>
                <Button size="sm" variant={l.pago_em ? "ghost" : "outline"} onClick={() => pagar.mutate(l)}>
                  <Check /> {l.pago_em ? "Desfazer" : l.tipo === "receita" ? "Recebi" : "Paguei"}
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label="Apagar lançamento" onClick={() => remover.mutate(l.id)}>
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <NovoLanc open={novo} onOpenChange={setNovo} cats={cats} onSaved={inval} />
    </Panel>
  );
}

function NovoLanc({ open, onOpenChange, cats, onSaved }: { open: boolean; onOpenChange: (b: boolean) => void; cats: Fin["categorias"]; onSaved: () => void }) {
  const [tipo, setTipo] = useState<"receita" | "despesa">("despesa");
  const [cat, setCat] = useState("aluguel");
  const [desc, setDesc] = useState("");
  const [valor, setValor] = useState("");
  const [venc, setVenc] = useState(today());
  const [pago, setPago] = useState(false);
  const [repetir, setRepetir] = useState("1");
  const save = useMutation({
    mutationFn: async () => {
      const n = Math.max(1, Math.min(24, Number(repetir) || 1));
      for (let i = 0; i < n; i++) {
        const d = new Date(`${venc}T12:00:00`);
        d.setMonth(d.getMonth() + i);
        const v = d.toISOString().slice(0, 10);
        await post("/api/financeiro/lancamentos", { tipo, categoria: cat, descricao: n > 1 ? `${desc} (${i + 1}/${n})` : desc, valor: parseMoney(valor), vencimento: v, pago_em: pago && i === 0 ? v : null });
      }
    },
    onSuccess: () => {
      onSaved();
      onOpenChange(false);
      setDesc("");
      setValor("");
      toast.success("Lançamento salvo.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const lista = tipo === "receita" ? cats.receita : cats.despesa;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Novo lançamento</DialogTitle>
          <DialogDescription>Conta a pagar ou a receber da loja.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            {(["despesa", "receita"] as const).map((t) => (
              <Button
                key={t}
                variant={tipo === t ? "default" : "outline"}
                onClick={() => {
                  setTipo(t);
                  setCat(t === "receita" ? "outras_receitas" : "aluguel");
                }}
              >
                {t === "despesa" ? "A pagar" : "A receber"}
              </Button>
            ))}
          </div>
          <Field label="Categoria">
            <Select value={cat} onValueChange={setCat}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {lista.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Descrição" htmlFor="l-desc">
            <Input id="l-desc" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Aluguel do pátio" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Valor (R$)" htmlFor="l-valor">
              <Input id="l-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
            </Field>
            <Field label="Vencimento" htmlFor="l-venc">
              <Input id="l-venc" type="date" value={venc} onChange={(e) => setVenc(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 items-end gap-3">
            <Field label="Repetir por (meses)" htmlFor="l-rep">
              <Input id="l-rep" type="number" min={1} max={24} value={repetir} onChange={(e) => setRepetir(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 pb-2 text-sm text-muted-foreground">
              <Switch checked={pago} onCheckedChange={setPago} /> Já foi pago
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending || desc.trim().length < 2 || !parseMoney(valor)}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LucroVeiculos() {
  const q = useQuery({ queryKey: ["financeiro", "lucro"], queryFn: () => get<Lucro[]>("/api/financeiro/lucro") });
  const [f, setF] = useState<"todos" | "vendidos" | "estoque">("todos");
  const lista = useMemo(() => (q.data ?? []).filter((x) => f === "todos" || (f === "vendidos" ? x.realizado : !x.realizado)), [q.data, f]);
  const vendidos = (q.data ?? []).filter((x) => x.realizado);
  const total = vendidos.reduce((a, b) => a + b.lucro, 0);
  return (
    <Panel
      title="Lucro por veículo"
      icon={TrendingUp}
      tone="verde"
      bodyClass="px-0 pb-2"
      actions={
        <Select value={f} onValueChange={(v) => setF(v as typeof f)}>
          <SelectTrigger size="sm" className="w-[150px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos</SelectItem>
            <SelectItem value="vendidos">Vendidos</SelectItem>
            <SelectItem value="estoque">Em estoque</SelectItem>
          </SelectContent>
        </Select>
      }
    >
      <p className="-mt-1 px-5 pb-3 text-sm text-muted-foreground">
        Vendidos: lucro real ({brl(total)} em {vendidos.length} carros). Em estoque: lucro esperado pelo preço anunciado. Lance os custos de cada carro em Painel do estoque.
      </p>
      {!q.data ? (
        <Skeleton className="mx-5 h-40" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="px-5 py-2 font-medium">Veículo</th>
                <th className="px-3 py-2 text-right font-medium">Compra</th>
                <th className="px-3 py-2 text-right font-medium">Preparação</th>
                <th className="px-3 py-2 text-right font-medium">Despachante</th>
                <th className="px-3 py-2 text-right font-medium">Comissão</th>
                <th className="px-3 py-2 text-right font-medium">Venda</th>
                <th className="px-3 py-2 text-right font-medium">Lucro</th>
                <th className="px-5 py-2 text-right font-medium">Dias</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((x) => (
                <tr key={x.id} className="border-b border-border/60 last:border-0">
                  <td className="px-5 py-2.5">
                    <span className="text-white">{x.titulo}</span>
                    <span className="ml-2">{x.realizado ? <Pill tone="verde">Vendido</Pill> : <Pill>Em estoque</Pill>}</span>
                    {x.sem_custo && (
                      <span className="ml-2 inline-flex items-center gap-1 text-xs text-[#ffd860]">
                        <AlertTriangle className="size-3" /> sem custos
                      </span>
                    )}
                  </td>
                  {(["compra", "preparacao", "despachante", "comissao"] as const).map((k) => (
                    <td key={k} className="num px-3 py-2.5 text-right text-muted-foreground">
                      {x.custos[k] ? brl(x.custos[k]) : "—"}
                    </td>
                  ))}
                  <td className="num px-3 py-2.5 text-right text-white">{brl(x.receita)}</td>
                  <td className={cn("num px-3 py-2.5 text-right font-semibold", x.lucro >= 0 ? "text-[#9fe3bf]" : "text-[#ffab9c]")}>
                    {x.sem_custo ? "—" : brl(x.lucro)}
                    {!x.sem_custo && x.margem_pct != null && <span className="ml-1 text-xs font-normal text-muted-foreground">{x.margem_pct}%</span>}
                  </td>
                  <td className={cn("num px-5 py-2.5 text-right", (x.dias ?? 0) > 60 && !x.realizado ? "text-[#ffab9c]" : "text-muted-foreground")}>{x.dias ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function Conciliacao({ cats }: { cats: Fin["categorias"] }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [trs, setTrs] = useState<(Tr & { usar: boolean; cat: string })[] | null>(null);
  const ler = useMutation({
    mutationFn: (f: File) => upload(f, {}, "/api/financeiro/ofx") as Promise<{ transacoes: Tr[] }>,
    onSuccess: (r) => setTrs(r.transacoes.map((t) => ({ ...t, usar: t.situacao === "sugerido", cat: t.valor >= 0 ? "outras_receitas" : "outras_despesas" }))),
    onError: (e: Error) => toast.error(e.message),
  });
  const salvar = useMutation({
    mutationFn: () =>
      post<{ conciliados: number }>("/api/financeiro/conciliar", {
        itens: (trs ?? [])
          .filter((t) => t.usar && t.situacao !== "conciliado")
          .map((t) => ({ fitid: t.fitid, data: t.data, valor: t.valor, descricao: t.descricao, lancamento_id: t.situacao === "sugerido" ? t.lancamento_id : null, criar: t.situacao === "sem_par" ? { categoria: t.cat } : null })),
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["financeiro"] });
      toast.success(`${r.conciliados} transações conciliadas.`);
      setTrs(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Panel
      title="Conciliação bancária"
      icon={FileUp}
      actions={
        <>
          <input
            ref={input}
            type="file"
            accept=".ofx,.OFX"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) ler.mutate(f);
              e.target.value = "";
            }}
          />
          <Button size="sm" onClick={() => input.current?.click()} disabled={ler.isPending}>
            <FileUp /> Importar extrato .ofx
          </Button>
        </>
      }
    >
      {!trs ? (
        <Empty icon={FileUp} title="Baixe o extrato em OFX no site do banco e importe aqui">
          O sistema acha o lançamento de mesmo valor (até 5 dias de diferença) e marca como pago. O que não tiver par você lança em um clique.
        </Empty>
      ) : (
        <>
          <ul className="divide-y divide-border/60 rounded-xl border border-border">
            {trs.map((t, i) => (
              <li key={t.fitid} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <Switch checked={t.usar || t.situacao === "conciliado"} disabled={t.situacao === "conciliado"} onCheckedChange={(b) => setTrs(trs.map((x, j) => (j === i ? { ...x, usar: b } : x)))} aria-label="Conciliar" />
                <div className="min-w-0 flex-1 basis-52">
                  <p className="truncate text-white">{t.descricao}</p>
                  <p className="text-sm text-muted-foreground">
                    {dateBR(t.data)} ·{" "}
                    {t.situacao === "conciliado" ? "já conciliado" : t.situacao === "sugerido" ? `par: ${t.lancamento?.descricao} (vence ${dateBR(t.lancamento?.vencimento)})` : "sem lançamento igual"}
                  </p>
                </div>
                {t.situacao === "sem_par" && t.usar && (
                  <Select value={t.cat} onValueChange={(v) => setTrs(trs.map((x, j) => (j === i ? { ...x, cat: v } : x)))}>
                    <SelectTrigger size="sm" className="w-[190px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(t.valor >= 0 ? cats.receita : cats.despesa).map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <span className={cn("num w-28 text-right font-semibold", t.valor >= 0 ? "text-[#9fe3bf]" : "text-white")}>{brl(t.valor)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTrs(null)}>
              Descartar
            </Button>
            <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
              Conciliar selecionadas
            </Button>
          </div>
        </>
      )}
    </Panel>
  );
}
