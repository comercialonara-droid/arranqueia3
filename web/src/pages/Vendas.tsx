import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeDollarSign, Car, FileSignature, FileText, HandCoins, Plus, Receipt, Search, Trophy, XCircle } from "lucide-react";
import { get, post } from "@/lib/api";
import { brl, phone } from "@/lib/format";
import { PageHeader, useMe } from "@/components/app/Shell";
import { buscaCep, dateBR, Empty, Field, Kpi, moneyIn, openDoc, Panel, parseMoney, Pill, today, UFS } from "@/components/app/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface Cliente {
  nome: string;
  tipo_pessoa: "fisica" | "juridica";
  doc: string;
  rg?: string | null;
  email?: string | null;
  telefone?: string | null;
  cep?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  municipio?: string | null;
  uf?: string | null;
}
interface Venda {
  id: number;
  vehicle_id: string;
  veiculo: string;
  placa: string | null;
  vendedor: string | null;
  data: string;
  valor_venda: number;
  forma_pagamento: string;
  troca: { marca: string; modelo: string; valor: number } | null;
  comissao: number | null;
  cliente: Cliente;
  status: "ativa" | "cancelada";
  nf_status: string | null;
  nf_id: number | null;
}
interface Data {
  vendas: Venda[];
  resumo: { mes: string; vendas: number; faturamento: number; ticket_medio: number; por_vendedor: { nome: string | null; n: number; total: number; comissao: number }[] };
  formas: Record<string, string>;
}
interface Opcoes {
  veiculos: { id: string; titulo: string; preco: number | null; foto: string | null }[];
  vendedores: { id: number; nome: string }[];
  formas: Record<string, string>;
}

const NF: Record<string, { t: string; tone: "verde" | "amarelo" | "vermelho" | "neutro" }> = {
  autorizada: { t: "NF-e emitida", tone: "verde" },
  processando: { t: "NF-e processando", tone: "amarelo" },
  erro: { t: "NF-e com erro", tone: "vermelho" },
  cancelada: { t: "NF-e cancelada", tone: "neutro" },
};

export default function Vendas() {
  const qc = useQueryClient();
  const me = useMe();
  const manager = me?.usuario.role !== "vendedor";
  const q = useQuery({ queryKey: ["vendas"], queryFn: () => get<Data>("/api/vendas") });
  const [nova, setNova] = useState(false);
  const [cancelar, setCancelar] = useState<Venda | null>(null);
  const [busca, setBusca] = useState("");

  const emitir = useMutation({
    mutationFn: (id: number) => post<{ id: number; numero: string }>("/api/notas/emitir", { tipo: "saida", venda_id: id }),
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ["vendas"] });
      qc.invalidateQueries({ queryKey: ["notas"] });
      toast.success(`NF-e nº ${n.numero} emitida.`, { action: { label: "Ver DANFE", onClick: () => openDoc(`/api/notas/${n.id}/danfe`) } });
    },
    onError: (e: Error) => toast.error(e.message, { duration: 8000 }),
  });
  const cancel = useMutation({
    mutationFn: (id: number) => post(`/api/vendas/${id}/cancelar`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["vendas"] });
      toast.success("Venda cancelada. O veículo voltou para o estoque.");
      setCancelar(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const d = q.data;
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (d?.vendas ?? []).filter((v) => !t || `${v.veiculo} ${v.cliente.nome} ${v.placa ?? ""} ${v.vendedor ?? ""}`.toLowerCase().includes(t));
  }, [d, busca]);

  return (
    <div>
      <PageHeader
        title="Vendas"
        description="Registre a venda e o sistema faz o resto: tira o carro do estoque e do site, lança a receita e a comissão, gera o contrato e emite a NF-e."
        actions={
          <Button onClick={() => setNova(true)}>
            <Plus /> Registrar venda
          </Button>
        }
      />
      {!d ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi icon={Car} label="Vendas no mês" value={d.resumo.vendas} tone="verde" />
            <Kpi icon={BadgeDollarSign} label="Faturamento no mês" value={brl(d.resumo.faturamento)} />
            <Kpi icon={Receipt} label="Ticket médio" value={brl(d.resumo.ticket_medio)} tone="amarelo" />
            <Kpi icon={Trophy} label="Quem mais vendeu" value={d.resumo.por_vendedor[0]?.nome ?? "—"} hint={d.resumo.por_vendedor[0] ? `${d.resumo.por_vendedor[0].n} vendas` : undefined} tone="amarelo" />
          </div>

          <Panel
            title="Histórico de vendas"
            icon={HandCoins}
            className="mt-5"
            bodyClass="px-0 pb-2"
            actions={
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Carro, cliente, placa" className="w-56 pl-8" aria-label="Buscar venda" />
              </div>
            }
          >
            {lista.length === 0 ? (
              <div className="px-5 pb-4">
                <Empty icon={HandCoins} title={d.vendas.length ? "Nada com essa busca" : "Nenhuma venda registrada"}>
                  {!d.vendas.length && "Quando fechar uma venda, registre aqui para gerar o contrato, a nota e o lucro do carro."}
                </Empty>
              </div>
            ) : (
              <ul className="divide-y divide-border/60">
                {lista.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                    <div className="min-w-0 flex-1 basis-60">
                      <p className="truncate font-medium text-white">
                        {v.veiculo}
                        {v.placa && <span className="ml-2 text-sm font-normal text-muted-foreground">{v.placa}</span>}
                      </p>
                      <p className="truncate text-sm text-muted-foreground">
                        {v.cliente.nome} · {dateBR(v.data)} · {d.formas[v.forma_pagamento] ?? v.forma_pagamento}
                        {v.vendedor ? ` · ${v.vendedor}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="num text-lg font-semibold text-white">{brl(v.valor_venda)}</p>
                      {v.troca && <p className="text-xs text-muted-foreground">troca {brl(v.troca.valor)}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {v.status === "cancelada" ? <Pill tone="vermelho">Cancelada</Pill> : v.nf_status ? <Pill tone={(NF[v.nf_status] ?? NF.erro).tone}>{(NF[v.nf_status] ?? NF.erro).t}</Pill> : null}
                      <Button size="sm" variant="outline" onClick={() => openDoc(`/api/vendas/${v.id}/contrato`)}>
                        <FileSignature /> Contrato
                      </Button>
                      {manager && v.status === "ativa" && (!v.nf_status || v.nf_status === "erro" || v.nf_status === "cancelada") && (
                        <Button size="sm" onClick={() => emitir.mutate(v.id)} disabled={emitir.isPending}>
                          <FileText /> Emitir NF-e
                        </Button>
                      )}
                      {v.nf_status === "autorizada" && v.nf_id && (
                        <Button size="sm" variant="outline" onClick={() => openDoc(`/api/notas/${v.nf_id}/danfe`)}>
                          <FileText /> DANFE
                        </Button>
                      )}
                      {manager && v.status === "ativa" && (
                        <Button size="icon-sm" variant="ghost" aria-label="Cancelar venda" onClick={() => setCancelar(v)}>
                          <XCircle />
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {manager && d.resumo.por_vendedor.length > 0 && (
            <Panel title="Vendas por vendedor neste mês" icon={Trophy} tone="amarelo" className="mt-5">
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {d.resumo.por_vendedor.map((p) => (
                  <li key={p.nome ?? "sem"} className="rounded-xl border border-border px-4 py-3">
                    <p className="font-medium text-white">{p.nome ?? "Sem vendedor"}</p>
                    <p className="text-sm text-muted-foreground">
                      {p.n} {p.n === 1 ? "venda" : "vendas"} · {brl(p.total)} · comissão {brl(p.comissao)}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}

      <NovaVenda open={nova} onOpenChange={setNova} manager={manager} />
      <Dialog open={!!cancelar} onOpenChange={(o) => !o && setCancelar(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancelar a venda do {cancelar?.veiculo}?</DialogTitle>
            <DialogDescription>O veículo volta para o estoque e para o site, e a receita em aberto sai do financeiro. Se a NF-e já foi emitida, cancele a nota em Notas fiscais.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCancelar(null)}>
              Voltar
            </Button>
            <Button variant="destructive" onClick={() => cancelar && cancel.mutate(cancelar.id)} disabled={cancel.isPending}>
              Cancelar venda
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const clienteVazio: Cliente = { nome: "", tipo_pessoa: "fisica", doc: "", telefone: "", email: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", uf: "RJ" };

export function ClienteForm({ c, set, idp = "c" }: { c: Cliente; set: (c: Cliente) => void; idp?: string }) {
  const up = (p: Partial<Cliente>) => set({ ...c, ...p });
  return (
    <div className="grid gap-3 sm:grid-cols-6">
      <Field label="Nome completo" htmlFor={`${idp}-nome`} className="sm:col-span-4">
        <Input id={`${idp}-nome`} value={c.nome} onChange={(e) => up({ nome: e.target.value })} autoComplete="off" />
      </Field>
      <Field label="Pessoa" className="sm:col-span-2">
        <Select value={c.tipo_pessoa} onValueChange={(v) => up({ tipo_pessoa: v as Cliente["tipo_pessoa"] })}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="fisica">Física (CPF)</SelectItem>
            <SelectItem value="juridica">Jurídica (CNPJ)</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field label={c.tipo_pessoa === "juridica" ? "CNPJ" : "CPF"} htmlFor={`${idp}-doc`} className="sm:col-span-2">
        <Input id={`${idp}-doc`} inputMode="numeric" value={c.doc} onChange={(e) => up({ doc: e.target.value })} />
      </Field>
      <Field label="Telefone" htmlFor={`${idp}-tel`} className="sm:col-span-2">
        <Input id={`${idp}-tel`} inputMode="tel" value={c.telefone ?? ""} onChange={(e) => up({ telefone: e.target.value })} />
      </Field>
      <Field label="E-mail" htmlFor={`${idp}-mail`} className="sm:col-span-2">
        <Input id={`${idp}-mail`} type="email" value={c.email ?? ""} onChange={(e) => up({ email: e.target.value })} />
      </Field>
      <Field label="CEP" htmlFor={`${idp}-cep`} className="sm:col-span-2" hint="Preenche o endereço sozinho">
        <Input
          id={`${idp}-cep`}
          inputMode="numeric"
          value={c.cep ?? ""}
          onChange={(e) => up({ cep: e.target.value })}
          onBlur={async () => {
            const a = await buscaCep(c.cep ?? "");
            if (a) set({ ...c, logradouro: a.logradouro || c.logradouro, bairro: a.bairro || c.bairro, municipio: a.municipio, uf: a.uf });
          }}
        />
      </Field>
      <Field label="Rua" htmlFor={`${idp}-rua`} className="sm:col-span-3">
        <Input id={`${idp}-rua`} value={c.logradouro ?? ""} onChange={(e) => up({ logradouro: e.target.value })} />
      </Field>
      <Field label="Número" htmlFor={`${idp}-num`} className="sm:col-span-1">
        <Input id={`${idp}-num`} value={c.numero ?? ""} onChange={(e) => up({ numero: e.target.value })} />
      </Field>
      <Field label="Bairro" htmlFor={`${idp}-bai`} className="sm:col-span-2">
        <Input id={`${idp}-bai`} value={c.bairro ?? ""} onChange={(e) => up({ bairro: e.target.value })} />
      </Field>
      <Field label="Cidade" htmlFor={`${idp}-cid`} className="sm:col-span-3">
        <Input id={`${idp}-cid`} value={c.municipio ?? ""} onChange={(e) => up({ municipio: e.target.value })} />
      </Field>
      <Field label="UF" className="sm:col-span-1">
        <Select value={c.uf ?? "RJ"} onValueChange={(v) => up({ uf: v })}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {UFS.map((u) => (
              <SelectItem key={u} value={u}>
                {u}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </div>
  );
}

function NovaVenda({ open, onOpenChange, manager }: { open: boolean; onOpenChange: (b: boolean) => void; manager: boolean }) {
  const qc = useQueryClient();
  const op = useQuery({ queryKey: ["vendas", "opcoes"], queryFn: () => get<Opcoes>("/api/vendas/opcoes"), enabled: open });
  const [veic, setVeic] = useState("");
  const [data, setData] = useState(today());
  const [valor, setValor] = useState("");
  const [forma, setForma] = useState("financiamento");
  const [entrada, setEntrada] = useState("");
  const [financiado, setFinanciado] = useState("");
  const [banco, setBanco] = useState("");
  const [vendedor, setVendedor] = useState("");
  const [comissao, setComissao] = useState("");
  const [cliente, setCliente] = useState<Cliente>(clienteVazio);
  const [contactId, setContactId] = useState<number | null>(null);
  const [temTroca, setTemTroca] = useState(false);
  const [troca, setTroca] = useState({ marca: "", modelo: "", ano: "", placa: "", km: "", valor: "", estoque: true });
  const [obs, setObs] = useState("");
  const [busca, setBusca] = useState("");
  const [pago, setPago] = useState(false);

  useEffect(() => {
    if (!open) return;
    setVeic("");
    setValor("");
    setCliente(clienteVazio);
    setContactId(null);
    setTemTroca(false);
    setObs("");
    setBusca("");
    setEntrada("");
    setFinanciado("");
    setComissao("");
  }, [open]);

  const clientes = useQuery({
    queryKey: ["clientes", busca],
    queryFn: () => get<{ id: number; nome: string | null; wa_id: string; nome_completo: string | null }[]>(`/api/clientes?q=${encodeURIComponent(busca)}`),
    enabled: open && busca.trim().length >= 2 && !contactId,
  });
  const v = op.data?.veiculos.find((x) => x.id === veic);
  const troc = forma.startsWith("troca");

  const save = useMutation({
    mutationFn: () =>
      post<{ id: number }>("/api/vendas", {
        vehicle_id: veic,
        contact_id: contactId,
        vendedor_id: vendedor ? Number(vendedor) : null,
        data,
        valor_venda: parseMoney(valor) ?? 0,
        forma_pagamento: forma,
        entrada: parseMoney(entrada),
        valor_financiado: parseMoney(financiado),
        banco: banco || null,
        troca:
          temTroca || troc
            ? { marca: troca.marca, modelo: troca.modelo, ano: Number(troca.ano) || null, placa: troca.placa || null, km: Number(troca.km) || null, valor: parseMoney(troca.valor) ?? 0, entrar_no_estoque: troca.estoque }
            : null,
        comissao: parseMoney(comissao),
        cliente,
        observacoes: obs || null,
        receita_paga: pago,
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["vendas"] });
      qc.invalidateQueries({ queryKey: ["estoque"] });
      qc.invalidateQueries({ queryKey: ["vehicles"] });
      onOpenChange(false);
      toast.success("Venda registrada. O carro saiu do estoque e do site.", { action: { label: "Abrir contrato", onClick: () => openDoc(`/api/vendas/${r.id}/contrato`) } });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Registrar venda</DialogTitle>
          <DialogDescription>Com CPF e endereço completos, a NF-e sai em um clique depois.</DialogDescription>
        </DialogHeader>

        <section className="grid gap-3 sm:grid-cols-6">
          <Field label="Veículo vendido" className="sm:col-span-4">
            <Select
              value={veic}
              onValueChange={(id) => {
                setVeic(id);
                const p = op.data?.veiculos.find((x) => x.id === id)?.preco;
                if (p && !valor) setValor(moneyIn(p));
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder={op.isPending ? "Carregando estoque…" : "Escolha no estoque"} />
              </SelectTrigger>
              <SelectContent>
                {op.data?.veiculos.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.titulo} · {brl(x.preco)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Data da venda" htmlFor="v-data" className="sm:col-span-2">
            <Input id="v-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </Field>
          <Field label="Valor da venda (R$)" htmlFor="v-valor" className="sm:col-span-2" hint={v?.preco ? `Anunciado por ${brl(v.preco)}` : undefined}>
            <Input id="v-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
          </Field>
          <Field label="Forma de pagamento" className="sm:col-span-2">
            <Select value={forma} onValueChange={setForma}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(op.data?.formas ?? {}).map(([k, t]) => (
                  <SelectItem key={k} value={k}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Entrada em dinheiro (R$)" htmlFor="v-ent" className="sm:col-span-2">
            <Input id="v-ent" inputMode="decimal" value={entrada} onChange={(e) => setEntrada(e.target.value)} />
          </Field>
          {forma.includes("financiamento") && (
            <>
              <Field label="Valor financiado (R$)" htmlFor="v-fin" className="sm:col-span-3">
                <Input id="v-fin" inputMode="decimal" value={financiado} onChange={(e) => setFinanciado(e.target.value)} />
              </Field>
              <Field label="Banco" htmlFor="v-banco" className="sm:col-span-3">
                <Input id="v-banco" value={banco} onChange={(e) => setBanco(e.target.value)} placeholder="Santander, BV, Itaú…" />
              </Field>
            </>
          )}
        </section>

        <section className="mt-2 rounded-xl border border-border p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-medium text-white">Carro do cliente na troca</h3>
            {!troc && <Switch checked={temTroca} onCheckedChange={setTemTroca} aria-label="Tem troca" />}
          </div>
          {(temTroca || troc) && (
            <div className="mt-3 grid gap-3 sm:grid-cols-6">
              <Field label="Marca" htmlFor="t-marca" className="sm:col-span-2">
                <Input id="t-marca" value={troca.marca} onChange={(e) => setTroca({ ...troca, marca: e.target.value })} />
              </Field>
              <Field label="Modelo" htmlFor="t-mod" className="sm:col-span-2">
                <Input id="t-mod" value={troca.modelo} onChange={(e) => setTroca({ ...troca, modelo: e.target.value })} />
              </Field>
              <Field label="Ano" htmlFor="t-ano" className="sm:col-span-1">
                <Input id="t-ano" inputMode="numeric" value={troca.ano} onChange={(e) => setTroca({ ...troca, ano: e.target.value })} />
              </Field>
              <Field label="Placa" htmlFor="t-placa" className="sm:col-span-1">
                <Input id="t-placa" value={troca.placa} onChange={(e) => setTroca({ ...troca, placa: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Km" htmlFor="t-km" className="sm:col-span-2">
                <Input id="t-km" inputMode="numeric" value={troca.km} onChange={(e) => setTroca({ ...troca, km: e.target.value })} />
              </Field>
              <Field label="Valor pago na troca (R$)" htmlFor="t-valor" className="sm:col-span-2">
                <Input id="t-valor" inputMode="decimal" value={troca.valor} onChange={(e) => setTroca({ ...troca, valor: e.target.value })} />
              </Field>
              <label className="flex items-center gap-2 text-sm text-muted-foreground sm:col-span-2 sm:mt-6">
                <Switch checked={troca.estoque} onCheckedChange={(b) => setTroca({ ...troca, estoque: b })} /> Entrar no estoque
              </label>
            </div>
          )}
        </section>

        <section className="mt-2 grid gap-3">
          <h3 className="font-medium text-white">Cliente</h3>
          {!contactId && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nas conversas por nome ou telefone (opcional)" className="pl-8" aria-label="Buscar cliente" />
              {clientes.data && clientes.data.length > 0 && (
                <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-xl">
                  {clientes.data.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted"
                        onClick={() => {
                          setContactId(c.id);
                          setCliente({ ...cliente, nome: c.nome_completo || c.nome || cliente.nome, telefone: phone(c.wa_id) });
                        }}
                      >
                        <span className="text-white">{c.nome_completo || c.nome || "Sem nome"}</span>
                        <span className="text-sm text-muted-foreground">{phone(c.wa_id)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {contactId && (
            <p className="text-sm text-muted-foreground">
              Ligada à conversa do cliente: o lead vai para Vendido no funil.{" "}
              <button className="text-placa hover:underline" onClick={() => setContactId(null)}>
                Desligar
              </button>
            </p>
          )}
          <ClienteForm c={cliente} set={setCliente} />
        </section>

        <section className="mt-2 grid gap-3 sm:grid-cols-6">
          {manager && (
            <Field label="Vendedor" className="sm:col-span-3">
              <Select value={vendedor} onValueChange={setVendedor}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Quem vendeu" />
                </SelectTrigger>
                <SelectContent>
                  {op.data?.vendedores.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {u.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          {manager && (
            <Field label="Comissão (R$)" htmlFor="v-com" className="sm:col-span-3" hint="Entra como custo do carro e conta a pagar">
              <Input id="v-com" inputMode="decimal" value={comissao} onChange={(e) => setComissao(e.target.value)} />
            </Field>
          )}
          <Field label="Observações do contrato" htmlFor="v-obs" className="sm:col-span-6">
            <Textarea id="v-obs" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: loja entrega com revisão feita e tanque cheio." />
          </Field>
          <label className="flex items-center gap-2 text-sm text-muted-foreground sm:col-span-6">
            <Switch checked={pago} onCheckedChange={setPago} /> O dinheiro já entrou (marca a receita como recebida)
          </label>
        </section>

        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending || !veic || !parseMoney(valor) || cliente.nome.trim().length < 3}>
            Registrar venda
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
