import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, CarFront, ClipboardCheck, FileSignature, ImagePlus, PenLine, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { del, get, post, put, upload } from "@/lib/api";
import { brl } from "@/lib/format";
import { PageHeader, useMe } from "@/components/app/Shell";
import { dateBR, Empty, Field, moneyIn, openDoc, parseMoney, Pill } from "@/components/app/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Check = "ok" | "atencao" | "ruim" | "na";
type AvStatus = "rascunho" | "ofertada" | "aceita" | "recusada" | "comprada";
interface Av {
  id: number;
  cliente_nome: string | null;
  cliente_telefone: string | null;
  placa: string | null;
  marca: string;
  modelo: string;
  versao: string | null;
  ano_fab: number | null;
  ano_modelo: number | null;
  km: number | null;
  cor: string | null;
  combustivel: string | null;
  checklist: Record<string, Check>;
  fotos: { url: string }[];
  fipe: number | null;
  fipe_codigo: string | null;
  media_anuncios: number | null;
  custos: { descricao: string; valor: number }[];
  margem: number | null;
  valor_sugerido: number | null;
  valor_ofertado: number | null;
  assinatura: string | boolean | null;
  assinado_em: string | null;
  status: AvStatus;
  observacoes: string | null;
  vehicle_id: string | null;
  avaliador?: string | null;
  created_at: string;
}
interface Data {
  avaliacoes: Av[];
  checklist: { id: string; label: string }[];
}

const STATUS: Record<AvStatus, { t: string; tone: "neutro" | "azul" | "verde" | "vermelho" | "amarelo" }> = {
  rascunho: { t: "Em vistoria", tone: "neutro" },
  ofertada: { t: "Proposta feita", tone: "azul" },
  aceita: { t: "Cliente aceitou", tone: "amarelo" },
  recusada: { t: "Recusada", tone: "vermelho" },
  comprada: { t: "Comprada", tone: "verde" },
};
const CHK: { v: Check; t: string; c: string }[] = [
  { v: "ok", t: "OK", c: "bg-verde text-asfalto" },
  { v: "atencao", t: "Atenção", c: "bg-faixa text-asfalto" },
  { v: "ruim", t: "Ruim", c: "bg-sinal text-white" },
  { v: "na", t: "N/A", c: "bg-muted text-white" },
];

export default function Avaliacoes() {
  const q = useQuery({ queryKey: ["avaliacoes"], queryFn: () => get<Data>("/api/avaliacoes") });
  const [aberta, setAberta] = useState<Av | "nova" | null>(null);
  const d = q.data;
  return (
    <div>
      <PageHeader
        title="Avaliação de usados"
        description="Vistoria no celular com checklist, fotos e assinatura do cliente. O sistema cruza FIPE e anúncios, tira os custos e a margem e sugere quanto pagar na troca."
        actions={
          <Button onClick={() => setAberta("nova")}>
            <Plus /> Nova avaliação
          </Button>
        }
      />
      {!d ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : d.avaliacoes.length === 0 ? (
        <Empty icon={ClipboardCheck} title="Nenhuma avaliação ainda">
          Quando o cliente trouxer o carro para a troca, abra uma avaliação pelo celular, ali no pátio.
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {d.avaliacoes.map((a) => (
            <button key={a.id} onClick={() => setAberta(a)} className="glow-card group overflow-hidden rounded-2xl text-left transition-colors hover:border-brilho/40">
              <div className="relative aspect-[16/9] bg-muted">
                {a.fotos[0] ? <img src={a.fotos[0].url} alt="" className="size-full object-cover" loading="lazy" /> : <CarFront className="absolute inset-0 m-auto size-10 text-muted-foreground" />}
                <span className="absolute left-3 top-3">
                  <Pill tone={STATUS[a.status].tone}>{STATUS[a.status].t}</Pill>
                </span>
              </div>
              <div className="p-4">
                <p className="text-sm text-muted-foreground">
                  {a.marca} {a.placa ? `· ${a.placa}` : ""}
                </p>
                <p className="truncate text-xl font-semibold text-white">
                  {a.modelo} {a.ano_modelo ?? ""}
                </p>
                <p className="mt-1 truncate text-sm text-muted-foreground">
                  {a.cliente_nome ?? "Cliente"} · {dateBR(a.created_at)}
                  {a.avaliador ? ` · ${a.avaliador}` : ""}
                </p>
                <div className="mt-3 flex items-end justify-between border-t border-border pt-3">
                  <span className="text-sm text-muted-foreground">{a.valor_ofertado ? "Ofertado" : "Sugerido"}</span>
                  <span className="num text-xl font-semibold text-white">{brl(a.valor_ofertado ?? a.valor_sugerido)}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
      {d && aberta && <Editor key={aberta === "nova" ? "nova" : aberta.id} av={aberta === "nova" ? null : aberta} checklist={d.checklist} onClose={() => setAberta(null)} />}
    </div>
  );
}

const vazio = (): Partial<Av> => ({ marca: "", modelo: "", checklist: {}, fotos: [], custos: [], status: "rascunho" });

function Editor({ av, checklist, onClose }: { av: Av | null; checklist: Data["checklist"]; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useMe();
  const manager = me?.usuario.role !== "vendedor";
  const full = useQuery({ queryKey: ["avaliacao", av?.id], queryFn: () => get<Av>(`/api/avaliacoes/${av!.id}`), enabled: !!av });
  const [f, setF] = useState<Partial<Av>>(av ?? vazio());
  const [id, setId] = useState<number | null>(av?.id ?? null);
  const [sign, setSign] = useState(false);
  const [comprar, setComprar] = useState(false);
  useEffect(() => {
    if (full.data) setF(full.data);
  }, [full.data]);
  const up = (p: Partial<Av>) => setF((x) => ({ ...x, ...p }));
  const fileRef = useRef<HTMLInputElement>(null);

  const sugerido = useQuery({
    queryKey: ["aval-calc", f.fipe, f.media_anuncios, f.custos, f.margem, f.checklist],
    queryFn: () => post<{ valor_sugerido: number | null }>("/api/avaliacoes/calcular", f),
    placeholderData: (p) => p,
  }).data?.valor_sugerido;

  const body = () => ({
    cliente_nome: f.cliente_nome || null,
    cliente_telefone: f.cliente_telefone || null,
    placa: f.placa || null,
    marca: f.marca,
    modelo: f.modelo,
    versao: f.versao || null,
    ano_fab: f.ano_fab ?? null,
    ano_modelo: f.ano_modelo ?? null,
    km: f.km ?? null,
    cor: f.cor || null,
    combustivel: f.combustivel || null,
    checklist: f.checklist ?? {},
    fotos: f.fotos ?? [],
    fipe: f.fipe ?? null,
    fipe_codigo: f.fipe_codigo ?? null,
    media_anuncios: f.media_anuncios ?? null,
    custos: (f.custos ?? []).filter((c) => c.descricao || c.valor),
    margem: f.margem ?? null,
    valor_ofertado: f.valor_ofertado ?? null,
    status: f.status,
    observacoes: f.observacoes || null,
  });
  const save = useMutation({
    mutationFn: () => (id ? put<Av>(`/api/avaliacoes/${id}`, body()) : post<Av>("/api/avaliacoes", body())),
    onSuccess: (a) => {
      setId(a.id);
      setF(a);
      qc.invalidateQueries({ queryKey: ["avaliacoes"] });
      toast.success("Avaliação salva.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remover = useMutation({
    mutationFn: () => del(`/api/avaliacoes/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["avaliacoes"] });
      onClose();
    },
  });
  const foto = useMutation({
    mutationFn: (file: File) => upload(file, {}, "/api/avaliacoes/fotos") as Promise<{ url: string }>,
    onSuccess: (r) => setF((x) => ({ ...x, fotos: [...(x.fotos ?? []), { url: r.url }] })),
    onError: (e: Error) => toast.error(e.message),
  });
  const ruins = Object.values(f.checklist ?? {}).filter((v) => v === "ruim").length;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{id ? `Avaliação nº ${id}` : "Nova avaliação"}</DialogTitle>
          <DialogDescription>Preencha no pátio, com o carro na sua frente. Dá para salvar e continuar depois.</DialogDescription>
        </DialogHeader>

        <section className="grid gap-3 sm:grid-cols-6">
          <Field label="Cliente" htmlFor="a-cli" className="sm:col-span-3">
            <Input id="a-cli" value={f.cliente_nome ?? ""} onChange={(e) => up({ cliente_nome: e.target.value })} />
          </Field>
          <Field label="Telefone" htmlFor="a-tel" className="sm:col-span-2">
            <Input id="a-tel" inputMode="tel" value={f.cliente_telefone ?? ""} onChange={(e) => up({ cliente_telefone: e.target.value })} />
          </Field>
          <Field label="Placa" htmlFor="a-placa" className="sm:col-span-1">
            <Input id="a-placa" value={f.placa ?? ""} onChange={(e) => up({ placa: e.target.value.toUpperCase() })} />
          </Field>
        </section>

        <Fipe onPick={(p) => up(p)} />

        <section className="grid gap-3 sm:grid-cols-6">
          <Field label="Marca" htmlFor="a-marca" className="sm:col-span-2">
            <Input id="a-marca" value={f.marca ?? ""} onChange={(e) => up({ marca: e.target.value })} />
          </Field>
          <Field label="Modelo" htmlFor="a-mod" className="sm:col-span-2">
            <Input id="a-mod" value={f.modelo ?? ""} onChange={(e) => up({ modelo: e.target.value })} />
          </Field>
          <Field label="Ano modelo" htmlFor="a-ano" className="sm:col-span-1">
            <Input id="a-ano" inputMode="numeric" value={f.ano_modelo ?? ""} onChange={(e) => up({ ano_modelo: Number(e.target.value) || null })} />
          </Field>
          <Field label="Km" htmlFor="a-km" className="sm:col-span-1">
            <Input id="a-km" inputMode="numeric" value={f.km ?? ""} onChange={(e) => up({ km: Number(e.target.value.replace(/\D/g, "")) || null })} />
          </Field>
          <Field label="Versão" htmlFor="a-ver" className="sm:col-span-3">
            <Input id="a-ver" value={f.versao ?? ""} onChange={(e) => up({ versao: e.target.value })} />
          </Field>
          <Field label="Cor" htmlFor="a-cor" className="sm:col-span-1">
            <Input id="a-cor" value={f.cor ?? ""} onChange={(e) => up({ cor: e.target.value })} />
          </Field>
          <Field label="Combustível" htmlFor="a-comb" className="sm:col-span-2">
            <Input id="a-comb" value={f.combustivel ?? ""} onChange={(e) => up({ combustivel: e.target.value })} />
          </Field>
        </section>

        <section>
          <h3 className="mb-2 font-medium text-white">Vistoria</h3>
          <ul className="grid gap-1.5 md:grid-cols-2">
            {checklist.map((c) => {
              const v = f.checklist?.[c.id];
              return (
                <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
                  <span className="text-sm text-white">{c.label}</span>
                  <span className="flex shrink-0 gap-1" role="radiogroup" aria-label={c.label}>
                    {CHK.map((o) => (
                      <button
                        key={o.v}
                        type="button"
                        role="radio"
                        aria-checked={v === o.v}
                        onClick={() => up({ checklist: { ...(f.checklist ?? {}), [c.id]: o.v } })}
                        className={cn("rounded-md px-2 py-1 text-xs font-semibold transition-colors", v === o.v ? o.c : "bg-white/[0.05] text-muted-foreground hover:text-white")}
                      >
                        {o.t}
                      </button>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-medium text-white">Fotos ({f.fotos?.length ?? 0})</h3>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="hidden"
              onChange={(e) => {
                for (const file of Array.from(e.target.files ?? [])) foto.mutate(file);
                e.target.value = "";
              }}
            />
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={foto.isPending}>
              <Camera /> Tirar ou enviar fotos
            </Button>
          </div>
          {f.fotos?.length ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {f.fotos.map((p, i) => (
                <div key={p.url} className="relative aspect-[4/3] overflow-hidden rounded-lg bg-muted">
                  <img src={p.url} alt={`Foto ${i + 1}`} className="size-full object-cover" />
                  <button aria-label={`Remover foto ${i + 1}`} className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/70 text-white" onClick={() => up({ fotos: f.fotos!.filter((_, j) => j !== i) })}>
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">
              <ImagePlus className="mx-auto mb-1 size-5" />
              Frente, traseira, laterais, painel com o km, pneus e qualquer avaria.
            </p>
          )}
        </section>

        <section className="grid gap-4 rounded-2xl border border-border p-4 md:grid-cols-[1fr_1fr]">
          <div className="grid gap-3">
            <h3 className="font-medium text-white">Quanto vale</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label="FIPE (R$)" htmlFor="a-fipe">
                <Input id="a-fipe" inputMode="decimal" value={moneyIn(f.fipe)} onChange={(e) => up({ fipe: parseMoney(e.target.value) })} />
              </Field>
              <Field label="Média dos anúncios (R$)" htmlFor="a-media" hint="Webmotors, OLX, Mobiauto">
                <Input id="a-media" inputMode="decimal" value={moneyIn(f.media_anuncios)} onChange={(e) => up({ media_anuncios: parseMoney(e.target.value) })} />
              </Field>
            </div>
            <Field label="Margem que a loja quer (R$)" htmlFor="a-margem" hint="Em branco: 12% da referência">
              <Input id="a-margem" inputMode="decimal" value={moneyIn(f.margem)} onChange={(e) => up({ margem: parseMoney(e.target.value) })} />
            </Field>
            <div>
              <p className="mb-1.5 text-sm font-medium text-white">Custos previstos para deixar pronto</p>
              {(f.custos ?? []).map((c, i) => (
                <div key={i} className="mb-1.5 flex gap-2">
                  <Input aria-label="Descrição do custo" value={c.descricao} placeholder="Pneus, funilaria, revisão…" onChange={(e) => up({ custos: f.custos!.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)) })} />
                  <Input aria-label="Valor do custo" className="w-32" inputMode="decimal" value={moneyIn(c.valor)} onChange={(e) => up({ custos: f.custos!.map((x, j) => (j === i ? { ...x, valor: parseMoney(e.target.value) ?? 0 } : x)) })} />
                  <Button size="icon" variant="ghost" aria-label="Remover custo" onClick={() => up({ custos: f.custos!.filter((_, j) => j !== i) })}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
              <Button size="sm" variant="outline" onClick={() => up({ custos: [...(f.custos ?? []), { descricao: "", valor: 0 }] })}>
                <Plus /> Custo
              </Button>
            </div>
          </div>
          <div className="flex flex-col justify-between gap-4 rounded-xl bg-white/[0.03] p-4">
            <div>
              <p className="text-sm text-muted-foreground">Valor sugerido para pagar</p>
              <p className="num mt-1 text-4xl font-semibold text-white">{brl(sugerido ?? null)}</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Referência (média entre FIPE e anúncios) menos custos previstos e margem
                {ruins ? `, menos 1,5% por item ruim na vistoria (${ruins})` : ""}.
              </p>
            </div>
            <Field label="Valor ofertado ao cliente (R$)" htmlFor="a-ofert">
              <Input id="a-ofert" inputMode="decimal" value={moneyIn(f.valor_ofertado)} onChange={(e) => up({ valor_ofertado: parseMoney(e.target.value), status: f.status === "rascunho" ? "ofertada" : f.status })} />
            </Field>
            <Field label="Situação">
              <Select value={f.status} onValueChange={(v) => up({ status: v as AvStatus })} disabled={f.status === "comprada"}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(STATUS) as AvStatus[])
                    .filter((s) => s !== "comprada" || f.status === "comprada")
                    .map((s) => (
                      <SelectItem key={s} value={s}>
                        {STATUS[s].t}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </section>

        <Field label="Observações" htmlFor="a-obs">
          <Textarea id="a-obs" rows={2} value={f.observacoes ?? ""} onChange={(e) => up({ observacoes: e.target.value })} />
        </Field>

        {f.assinado_em && <p className="text-sm text-[#9fe3bf]">Cliente assinou em {new Date(f.assinado_em).toLocaleString("pt-BR")}.</p>}

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {id && manager && f.status !== "comprada" && (
              <Button variant="ghost" onClick={() => remover.mutate()}>
                <Trash2 /> Apagar
              </Button>
            )}
            {id && (
              <Button variant="outline" onClick={() => openDoc(`/api/avaliacoes/${id}/termo`)}>
                <FileSignature /> Termo
              </Button>
            )}
            {id && !f.assinado_em && (
              <Button variant="outline" onClick={() => setSign(true)}>
                <PenLine /> Assinatura do cliente
              </Button>
            )}
            {id && manager && f.status !== "comprada" && (
              <Button variant="outline" onClick={() => setComprar(true)}>
                <ShoppingCart /> Comprar para o estoque
              </Button>
            )}
          </div>
          <Button onClick={() => save.mutate()} disabled={save.isPending || !f.marca || !f.modelo}>
            Salvar avaliação
          </Button>
        </DialogFooter>
        {id && <Assinatura open={sign} onOpenChange={setSign} id={id} onDone={(a) => setF(a)} />}
        {id && <Comprar open={comprar} onOpenChange={setComprar} id={id} sugerido={f.valor_ofertado ?? sugerido ?? null} onDone={(a) => setF(a)} />}
      </DialogContent>
    </Dialog>
  );
}

/** Consulta a tabela FIPE em cascata: tipo › marca › modelo › ano. */
function Fipe({ onPick }: { onPick: (p: Partial<Av>) => void }) {
  const [tipo, setTipo] = useState("carros");
  const [marca, setMarca] = useState("");
  const [modelo, setModelo] = useState("");
  const [ano, setAno] = useState("");
  const marcas = useQuery({ queryKey: ["fipe", tipo], queryFn: () => get<{ codigo: string; nome: string }[]>(`/api/fipe/${tipo}/marcas`), staleTime: Infinity, retry: false });
  const modelos = useQuery({ queryKey: ["fipe", tipo, marca], queryFn: () => get<{ modelos: { codigo: number; nome: string }[] }>(`/api/fipe/${tipo}/marcas/${marca}/modelos`), enabled: !!marca, staleTime: Infinity });
  const anos = useQuery({ queryKey: ["fipe", tipo, marca, modelo], queryFn: () => get<{ codigo: string; nome: string }[]>(`/api/fipe/${tipo}/marcas/${marca}/modelos/${modelo}/anos`), enabled: !!modelo, staleTime: Infinity });
  const valor = useMutation({
    mutationFn: (a: string) => get<{ Valor: string; Marca: string; Modelo: string; AnoModelo: number; Combustivel: string; CodigoFipe: string }>(`/api/fipe/${tipo}/marcas/${marca}/modelos/${modelo}/anos/${a}`),
    onSuccess: (r) => {
      const nomeModelo = r.Modelo.split(" ");
      onPick({ marca: r.Marca, modelo: nomeModelo[0], versao: nomeModelo.slice(1).join(" "), ano_modelo: r.AnoModelo < 3000 ? r.AnoModelo : null, combustivel: r.Combustivel, fipe: parseMoney(r.Valor), fipe_codigo: r.CodigoFipe });
      toast.success(`FIPE ${r.CodigoFipe}: ${r.Valor}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (marcas.isError)
    return <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">A consulta à tabela FIPE não respondeu agora. Preencha os dados e o valor da FIPE à mão.</p>;
  return (
    <section className="grid gap-3 rounded-2xl border border-brilho/30 bg-brilho/[0.05] p-4 sm:grid-cols-4">
      <p className="text-sm font-medium text-white sm:col-span-4">Buscar na tabela FIPE (preenche os dados e o valor)</p>
      <Select
        value={tipo}
        onValueChange={(v) => {
          setTipo(v);
          setMarca("");
          setModelo("");
        }}
      >
        <SelectTrigger className="w-full" aria-label="Tipo">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="carros">Carros</SelectItem>
          <SelectItem value="motos">Motos</SelectItem>
        </SelectContent>
      </Select>
      <Select
        value={marca}
        onValueChange={(v) => {
          setMarca(v);
          setModelo("");
        }}
      >
        <SelectTrigger className="w-full" aria-label="Marca">
          <SelectValue placeholder={marcas.isPending ? "Carregando…" : "Marca"} />
        </SelectTrigger>
        <SelectContent>
          {marcas.data?.map((m) => (
            <SelectItem key={m.codigo} value={String(m.codigo)}>
              {m.nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={modelo} onValueChange={setModelo} disabled={!marca}>
        <SelectTrigger className="w-full" aria-label="Modelo">
          <SelectValue placeholder="Modelo" />
        </SelectTrigger>
        <SelectContent>
          {modelos.data?.modelos.map((m) => (
            <SelectItem key={m.codigo} value={String(m.codigo)}>
              {m.nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={ano}
        onValueChange={(v) => {
          setAno(v);
          valor.mutate(v);
        }}
        disabled={!modelo}
      >
        <SelectTrigger className="w-full" aria-label="Ano">
          <SelectValue placeholder="Ano" />
        </SelectTrigger>
        <SelectContent>
          {anos.data?.map((a) => (
            <SelectItem key={a.codigo} value={a.codigo}>
              {a.nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </section>
  );
}

function Assinatura({ open, onOpenChange, id, onDone }: { open: boolean; onOpenChange: (b: boolean) => void; id: number; onDone: (a: Av) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tem, setTem] = useState(false);
  const drawing = useRef(false);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      const c = canvas.current;
      if (!c) return;
      const r = c.getBoundingClientRect();
      c.width = r.width * devicePixelRatio;
      c.height = r.height * devicePixelRatio;
      const ctx = c.getContext("2d")!;
      ctx.scale(devicePixelRatio, devicePixelRatio);
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#111";
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, r.width, r.height);
      setTem(false);
    }, 50);
    return () => clearTimeout(t);
  }, [open]);
  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const save = useMutation({
    mutationFn: () => post<Av>(`/api/avaliacoes/${id}/assinatura`, { assinatura: canvas.current!.toDataURL("image/png") }),
    onSuccess: (a) => {
      onDone(a);
      onOpenChange(false);
      toast.success("Assinatura registrada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Assinatura do cliente</DialogTitle>
          <DialogDescription>O cliente assina com o dedo, confirmando os dados e o valor ofertado.</DialogDescription>
        </DialogHeader>
        <canvas
          ref={canvas}
          className="h-48 w-full touch-none rounded-xl bg-white"
          aria-label="Área para assinar"
          onPointerDown={(e) => {
            drawing.current = true;
            const ctx = canvas.current!.getContext("2d")!;
            const [x, y] = pos(e);
            ctx.beginPath();
            ctx.moveTo(x, y);
            (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!drawing.current) return;
            const ctx = canvas.current!.getContext("2d")!;
            const [x, y] = pos(e);
            ctx.lineTo(x, y);
            ctx.stroke();
            setTem(true);
          }}
          onPointerUp={() => (drawing.current = false)}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          <Button onClick={() => save.mutate()} disabled={!tem || save.isPending}>
            Confirmar assinatura
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Comprar({ open, onOpenChange, id, sugerido, onDone }: { open: boolean; onOpenChange: (b: boolean) => void; id: number; sugerido: number | null; onDone: (a: Av) => void }) {
  const qc = useQueryClient();
  const [valor, setValor] = useState(moneyIn(sugerido));
  const [lancar, setLancar] = useState(true);
  useEffect(() => setValor(moneyIn(sugerido)), [sugerido, open]);
  const m = useMutation({
    mutationFn: () => post<{ avaliacao: Av; vehicle_id: string }>(`/api/avaliacoes/${id}/comprar`, { valor: parseMoney(valor), lancar }),
    onSuccess: (r) => {
      onDone(r.avaliacao);
      qc.invalidateQueries({ queryKey: ["avaliacoes"] });
      qc.invalidateQueries({ queryKey: ["vehicles"] });
      onOpenChange(false);
      toast.success("Carro entrou no estoque como reservado. Defina o preço e publique quando estiver pronto.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Comprar para o estoque</DialogTitle>
          <DialogDescription>O carro entra no estoque com as fotos da vistoria, e o valor pago vira custo de compra. Os custos previstos entram como preparação.</DialogDescription>
        </DialogHeader>
        <Field label="Valor pago (R$)" htmlFor="c-valor">
          <Input id="c-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Switch checked={lancar} onCheckedChange={setLancar} /> Lançar como conta a pagar no financeiro
        </label>
        <DialogFooter>
          <Button onClick={() => m.mutate()} disabled={m.isPending || !parseMoney(valor)}>
            Confirmar compra
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
