import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Download, FileInput, FileOutput, FileText, KeyRound, RefreshCw, Settings2, XCircle } from "lucide-react";
import { get, post, put } from "@/lib/api";
import { brl } from "@/lib/format";
import { PageHeader } from "@/components/app/Shell";
import { dateBR, Empty, Field, openDoc, Panel, parseMoney, Pill, UFS } from "@/components/app/kit";
import { ClienteForm, type Cliente } from "@/pages/Vendas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Nota {
  id: number;
  tipo: "saida" | "entrada";
  vehicle_id: string | null;
  venda_id: number | null;
  destinatario: string | null;
  valor: number;
  status: "processando" | "autorizada" | "erro" | "cancelada" | "denegada";
  ambiente: string;
  demo: number;
  numero: string | null;
  serie: string | null;
  chave: string | null;
  mensagem: string | null;
  created_at: string;
}
interface Fiscal {
  ambiente: "homologacao" | "producao";
  token_configurado: boolean;
  cnpj: string;
  inscricao_estadual: string;
  razao_social: string;
  nome_fantasia: string;
  regime_tributario: "1" | "2" | "3";
  logradouro: string;
  numero: string;
  bairro: string;
  municipio: string;
  uf: string;
  cep: string;
  serie: string;
  ncm_padrao: string;
  cfop_venda: string;
  cfop_entrada: string;
  natureza_venda: string;
  natureza_entrada: string;
  cst_icms: string;
  info_complementar: string;
}
interface Data {
  notas: Nota[];
  fiscal: Fiscal;
  pendencias: string[];
  demo: boolean;
}

const ST: Record<Nota["status"], { t: string; tone: "verde" | "amarelo" | "vermelho" | "neutro" }> = {
  autorizada: { t: "Autorizada", tone: "verde" },
  processando: { t: "Processando", tone: "amarelo" },
  erro: { t: "Rejeitada", tone: "vermelho" },
  cancelada: { t: "Cancelada", tone: "neutro" },
  denegada: { t: "Denegada", tone: "vermelho" },
};

export default function NotasFiscais() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["notas"], queryFn: () => get<Data>("/api/notas") });
  const [cfg, setCfg] = useState(false);
  const [entrada, setEntrada] = useState(false);
  const [cancelar, setCancelar] = useState<Nota | null>(null);
  const inval = () => qc.invalidateQueries({ queryKey: ["notas"] });
  const consultar = useMutation({ mutationFn: (id: number) => post(`/api/notas/${id}/consultar`), onSuccess: inval, onError: (e: Error) => toast.error(e.message) });
  const d = q.data;
  return (
    <div>
      <PageHeader
        title="Notas fiscais"
        description="NF-e de saída na venda e de entrada na compra do usado, com DANFE e XML guardados. A emissão usa a Focus NFe com o certificado da loja."
        actions={
          <>
            <Button variant="outline" onClick={() => setCfg(true)}>
              <Settings2 /> Configurar emissão
            </Button>
            <Button onClick={() => setEntrada(true)}>
              <FileInput /> NF-e de entrada
            </Button>
          </>
        }
      />
      {!d ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <>
          {d.demo ? (
            <div className="mb-5 flex flex-wrap items-start gap-3 rounded-2xl border border-faixa/40 bg-faixa/[0.08] p-4">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-[#ffd860]" />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-white">Modo demonstração: as notas não vão para a SEFAZ</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Para emitir de verdade: crie a conta da loja na Focus NFe, envie o certificado digital A1 por lá e cole o token em Configurar emissão. Comece em homologação para testar.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setCfg(true)}>
                <KeyRound /> Colocar o token
              </Button>
            </div>
          ) : (
            d.pendencias.length > 0 && (
              <p className="mb-5 rounded-2xl border border-sinal/40 bg-sinal/10 p-4 text-sm text-[#ffab9c]">Falta preencher em Configurar emissão: {d.pendencias.join(", ")}.</p>
            )
          )}
          {!d.demo && (
            <p className="mb-4 text-sm text-muted-foreground">
              Ambiente: <span className="text-white">{d.fiscal.ambiente === "producao" ? "Produção (vale de verdade)" : "Homologação (teste)"}</span>
            </p>
          )}

          <Panel title="Notas emitidas" icon={FileText} bodyClass="px-0 pb-2">
            {d.notas.length === 0 ? (
              <div className="px-5 pb-4">
                <Empty icon={FileText} title="Nenhuma nota ainda">
                  Emita a NF-e de saída pela tela de Vendas, depois de registrar a venda. A de entrada é para o carro que a loja comprou.
                </Empty>
              </div>
            ) : (
              <ul className="divide-y divide-border/60">
                {d.notas.map((n) => (
                  <li key={n.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                    <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${n.tipo === "saida" ? "bg-brilho/15 text-[#a9c4ff]" : "bg-verde/15 text-[#9fe3bf]"}`}>
                      {n.tipo === "saida" ? <FileOutput className="size-4" /> : <FileInput className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1 basis-60">
                      <p className="truncate font-medium text-white">
                        {n.tipo === "saida" ? "Saída" : "Entrada"} {n.numero ? `nº ${n.numero}` : ""} {n.serie ? `· série ${n.serie}` : ""} · {n.destinatario}
                      </p>
                      <p className="truncate text-sm text-muted-foreground">
                        {dateBR(n.created_at)}
                        {n.demo ? " · demonstração" : ""}
                        {n.mensagem && n.status !== "autorizada" ? ` · ${n.mensagem}` : ""}
                      </p>
                    </div>
                    <span className="num font-semibold text-white">{brl(n.valor)}</span>
                    <Pill tone={ST[n.status].tone}>{ST[n.status].t}</Pill>
                    <div className="flex gap-1.5">
                      {n.status === "autorizada" || n.status === "cancelada" ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => openDoc(`/api/notas/${n.id}/danfe`)}>
                            <FileText /> DANFE
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => openDoc(`/api/notas/${n.id}/xml`)}>
                            <Download /> XML
                          </Button>
                        </>
                      ) : null}
                      {n.status === "processando" && (
                        <Button size="sm" variant="outline" onClick={() => consultar.mutate(n.id)}>
                          <RefreshCw /> Atualizar
                        </Button>
                      )}
                      {n.status === "autorizada" && (
                        <Button size="icon-sm" variant="ghost" aria-label="Cancelar nota" onClick={() => setCancelar(n)}>
                          <XCircle />
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <ConfigFiscal open={cfg} onOpenChange={setCfg} f={d.fiscal} onSaved={inval} />
          <EntradaDialog open={entrada} onOpenChange={setEntrada} onSaved={inval} />
          <CancelarDialog nota={cancelar} onClose={() => setCancelar(null)} onSaved={inval} />
        </>
      )}
    </div>
  );
}

function ConfigFiscal({ open, onOpenChange, f, onSaved }: { open: boolean; onOpenChange: (b: boolean) => void; f: Fiscal; onSaved: () => void }) {
  const [x, setX] = useState(f);
  const [token, setToken] = useState("");
  useEffect(() => {
    setX(f);
    setToken("");
  }, [f, open]);
  const up = (p: Partial<Fiscal>) => setX({ ...x, ...p });
  const save = useMutation({
    mutationFn: (remover?: boolean) => {
      const { token_configurado, ...rest } = x;
      return put("/api/notas/config", { ...rest, token: token || null, remover_token: !!remover });
    },
    onSuccess: () => {
      onSaved();
      onOpenChange(false);
      toast.success("Configuração fiscal salva.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const txt = (k: keyof Fiscal, label: string, cls = "sm:col-span-2", hint?: string) => (
    <Field label={label} htmlFor={`f-${k}`} className={cls} hint={hint}>
      <Input id={`f-${k}`} value={String(x[k] ?? "")} onChange={(e) => up({ [k]: e.target.value } as Partial<Fiscal>)} />
    </Field>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Configurar emissão de NF-e</DialogTitle>
          <DialogDescription>Confira CFOP, CST e NCM com o contador da loja antes de passar para produção.</DialogDescription>
        </DialogHeader>
        <h3 className="font-medium text-white">Conexão com a Focus NFe</h3>
        <div className="grid gap-3 sm:grid-cols-6">
          <Field label="Ambiente" className="sm:col-span-2">
            <Select value={x.ambiente} onValueChange={(v) => up({ ambiente: v as Fiscal["ambiente"] })}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="homologacao">Homologação (teste)</SelectItem>
                <SelectItem value="producao">Produção</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Token da API" htmlFor="f-token" className="sm:col-span-4" hint={f.token_configurado ? "Já existe um token salvo. Deixe em branco para manter." : "Fica guardado criptografado. Ninguém vê depois de salvo."}>
            <Input id="f-token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={f.token_configurado ? "••••••••••••" : "Cole o token da loja"} />
          </Field>
        </div>
        <h3 className="mt-2 font-medium text-white">Emitente</h3>
        <div className="grid gap-3 sm:grid-cols-6">
          {txt("razao_social", "Razão social", "sm:col-span-4")}
          {txt("cnpj", "CNPJ")}
          {txt("nome_fantasia", "Nome fantasia", "sm:col-span-4")}
          {txt("inscricao_estadual", "Inscrição estadual")}
          <Field label="Regime tributário" className="sm:col-span-3">
            <Select value={x.regime_tributario} onValueChange={(v) => up({ regime_tributario: v as Fiscal["regime_tributario"] })}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Simples Nacional</SelectItem>
                <SelectItem value="2">Simples Nacional, excesso de sublimite</SelectItem>
                <SelectItem value="3">Regime normal</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {txt("cep", "CEP", "sm:col-span-3")}
          {txt("logradouro", "Rua", "sm:col-span-4")}
          {txt("numero", "Número")}
          {txt("bairro", "Bairro", "sm:col-span-3")}
          {txt("municipio", "Cidade", "sm:col-span-2")}
          <Field label="UF" className="sm:col-span-1">
            <Select value={x.uf} onValueChange={(v) => up({ uf: v })}>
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
        <h3 className="mt-2 font-medium text-white">Tributação do veículo usado</h3>
        <div className="grid gap-3 sm:grid-cols-6">
          {txt("cfop_venda", "CFOP de venda", "sm:col-span-1")}
          {txt("cfop_entrada", "CFOP de entrada", "sm:col-span-1")}
          {txt("cst_icms", "CST/CSOSN ICMS", "sm:col-span-1")}
          {txt("ncm_padrao", "NCM", "sm:col-span-1")}
          {txt("serie", "Série", "sm:col-span-2")}
          {txt("natureza_venda", "Natureza da venda", "sm:col-span-3")}
          {txt("natureza_entrada", "Natureza da entrada", "sm:col-span-3")}
          <Field label="Informações complementares" htmlFor="f-info" className="sm:col-span-6" hint="Os dados do veículo (placa, chassi, Renavam, km) entram sozinhos.">
            <Textarea id="f-info" rows={2} value={x.info_complementar} onChange={(e) => up({ info_complementar: e.target.value })} />
          </Field>
        </div>
        <DialogFooter className="gap-2">
          {f.token_configurado && (
            <Button variant="ghost" onClick={() => save.mutate(true)}>
              Remover token
            </Button>
          )}
          <Button onClick={() => save.mutate(false)} disabled={save.isPending}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EntradaDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (b: boolean) => void; onSaved: () => void }) {
  const op = useQuery({ queryKey: ["vendas", "opcoes"], queryFn: () => get<{ veiculos: { id: string; titulo: string }[] }>("/api/vendas/opcoes"), enabled: open });
  const [veic, setVeic] = useState("");
  const [valor, setValor] = useState("");
  const [c, setC] = useState<Cliente>({ nome: "", tipo_pessoa: "fisica", doc: "", uf: "RJ" });
  const emitir = useMutation({
    mutationFn: () => post<{ id: number; numero: string }>("/api/notas/emitir", { tipo: "entrada", vehicle_id: veic, valor: parseMoney(valor), cliente: c }),
    onSuccess: (n) => {
      onSaved();
      onOpenChange(false);
      toast.success(`NF-e de entrada nº ${n.numero} emitida.`, { action: { label: "DANFE", onClick: () => openDoc(`/api/notas/${n.id}/danfe`) } });
    },
    onError: (e: Error) => toast.error(e.message, { duration: 8000 }),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>NF-e de entrada</DialogTitle>
          <DialogDescription>Para o veículo que a loja comprou de pessoa física. Os dados são de quem vendeu para a loja.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-6">
          <Field label="Veículo comprado" className="sm:col-span-4">
            <Select value={veic} onValueChange={setVeic}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Escolha no estoque" />
              </SelectTrigger>
              <SelectContent>
                {op.data?.veiculos.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.titulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Valor pago (R$)" htmlFor="e-valor" className="sm:col-span-2" hint="Em branco: usa o custo de compra lançado">
            <Input id="e-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
          </Field>
        </div>
        <h3 className="mt-2 font-medium text-white">Quem vendeu para a loja</h3>
        <ClienteForm c={c} set={setC} idp="e" />
        <DialogFooter>
          <Button onClick={() => emitir.mutate()} disabled={emitir.isPending || !veic || c.nome.trim().length < 3}>
            Emitir NF-e de entrada
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelarDialog({ nota, onClose, onSaved }: { nota: Nota | null; onClose: () => void; onSaved: () => void }) {
  const [j, setJ] = useState("");
  useEffect(() => setJ(""), [nota]);
  const m = useMutation({
    mutationFn: () => post(`/api/notas/${nota!.id}/cancelar`, { justificativa: j }),
    onSuccess: () => {
      onSaved();
      onClose();
      toast.success("Nota cancelada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={!!nota} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancelar a NF-e nº {nota?.numero}</DialogTitle>
          <DialogDescription>A SEFAZ aceita cancelamento em até 24 horas da autorização na maioria dos estados.</DialogDescription>
        </DialogHeader>
        <Field label="Justificativa" htmlFor="j" hint={`${j.trim().length} de no mínimo 15 caracteres`}>
          <Textarea id="j" rows={3} value={j} onChange={(e) => setJ(e.target.value)} placeholder="Venda desfeita a pedido do cliente" />
        </Field>
        <DialogFooter>
          <Button variant="destructive" onClick={() => m.mutate()} disabled={m.isPending || j.trim().length < 15}>
            Cancelar nota
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
