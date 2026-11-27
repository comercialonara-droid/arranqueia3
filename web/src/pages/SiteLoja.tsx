import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, ExternalLink, Globe, ImagePlus, MessageSquareQuote, Monitor, Plus, Smartphone, Trash2 } from "lucide-react";
import { get, put, upload } from "@/lib/api";
import { PageHeader } from "@/components/app/Shell";
import { Field, Kpi, Panel } from "@/components/app/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface Site {
  ativo: boolean;
  dominio: string;
  cor_destaque: string;
  logo_url: string;
  hero_url: string;
  titulo: string;
  subtitulo: string;
  chamada_topo: string;
  sobre: string;
  whatsapp: string;
  telefones: string;
  cnpj: string;
  condicoes: { titulo: string; texto: string }[];
  depoimentos: { autor: string; texto: string; handle?: string }[];
  mostrar_precos: boolean;
  meta_pixel_id: string;
}
interface Data {
  site: Site;
  endereco: string;
  dominio_url: string | null;
  no_site: number;
  leads_30d: number;
  dns: { tipo: string; nome: string; valor: string };
}

const CORES = ["#f5c400", "#3b7dff", "#e11d2e", "#16a34a", "#f97316", "#a855f7", "#ffffff"];

export default function SiteLoja() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["site"], queryFn: () => get<Data>("/api/site") });
  const [f, setF] = useState<Site | null>(null);
  const [tela, setTela] = useState<"desk" | "cel">("desk");
  const [v, setV] = useState(0);
  useEffect(() => {
    if (q.data) setF(q.data.site);
  }, [q.data]);
  const up = (p: Partial<Site>) => setF((x) => (x ? { ...x, ...p } : x));
  const save = useMutation({
    mutationFn: () => put<Site>("/api/site", f),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site"] });
      setV((x) => x + 1);
      toast.success("Site atualizado. Já está no ar.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const d = q.data;
  const copiar = (t: string) => navigator.clipboard.writeText(t).then(() => toast.success("Copiado."));

  return (
    <div>
      <PageHeader
        title="Site da loja"
        description="Site pronto, no padrão Salles Car, ligado ao estoque: carro cadastrado entra, carro vendido sai. O formulário e o botão de WhatsApp mandam o cliente para a fila."
        actions={
          d && (
            <>
              <Button variant="outline" onClick={() => window.open(d.dominio_url ?? d.endereco, "_blank", "noopener")}>
                <ExternalLink /> Abrir o site
              </Button>
              <Button onClick={() => save.mutate()} disabled={save.isPending || !f}>
                Salvar e publicar
              </Button>
            </>
          )
        }
      />
      {!d || !f ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi icon={Globe} label="Situação" value={f.ativo ? "No ar" : "Em manutenção"} tone={f.ativo ? "verde" : "amarelo"} />
            <Kpi icon={Monitor} label="Veículos no site" value={d.no_site} hint="com preço e não vendidos" />
            <Kpi icon={MessageSquareQuote} label="Contatos pelo site" value={d.leads_30d} hint="últimos 30 dias" tone="amarelo" />
            <div className="glow-card rounded-2xl p-4">
              <p className="text-sm text-muted-foreground">Endereço</p>
              <button className="mt-2 flex w-full items-center gap-2 text-left text-sm text-white hover:underline" onClick={() => copiar(d.dominio_url ?? d.endereco)}>
                <span className="truncate">{(d.dominio_url ?? d.endereco).replace(/^https?:\/\//, "")}</span>
                <Copy className="size-3.5 shrink-0" />
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <div className="grid content-start gap-5">
              <Panel title="Marca e capa" icon={ImagePlus}>
                <div className="grid gap-4">
                  <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
                    <span>
                      <span className="block font-medium text-white">Site no ar</span>
                      <span className="block text-sm text-muted-foreground">Desligado, mostra uma página de manutenção.</span>
                    </span>
                    <Switch checked={f.ativo} onCheckedChange={(b) => up({ ativo: b })} />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Imagem label="Logo" url={f.logo_url} onChange={(u) => up({ logo_url: u })} />
                    <Imagem label="Foto da capa (fachada ou pátio)" url={f.hero_url} onChange={(u) => up({ hero_url: u })} />
                  </div>
                  <Field label="Cor de destaque">
                    <div className="flex flex-wrap items-center gap-2">
                      {CORES.map((c) => (
                        <button key={c} aria-label={`Cor ${c}`} onClick={() => up({ cor_destaque: c })} className={cn("size-8 rounded-full border-2", f.cor_destaque === c ? "border-white" : "border-transparent")} style={{ background: c }} />
                      ))}
                      <Input aria-label="Cor personalizada" value={f.cor_destaque} onChange={(e) => up({ cor_destaque: e.target.value })} className="w-28" />
                    </div>
                  </Field>
                  <Field label="Frase de cima" htmlFor="s-ch">
                    <Input id="s-ch" value={f.chamada_topo} onChange={(e) => up({ chamada_topo: e.target.value })} />
                  </Field>
                  <Field label="Título da capa" htmlFor="s-tit" hint="Curto e forte. Aparece gigante.">
                    <Input id="s-tit" value={f.titulo} onChange={(e) => up({ titulo: e.target.value })} />
                  </Field>
                  <Field label="Texto da capa" htmlFor="s-sub">
                    <Textarea id="s-sub" rows={2} value={f.subtitulo} onChange={(e) => up({ subtitulo: e.target.value })} />
                  </Field>
                  <Field label="Sobre a loja (rodapé)" htmlFor="s-sobre">
                    <Textarea id="s-sobre" rows={3} value={f.sobre} onChange={(e) => up({ sobre: e.target.value })} />
                  </Field>
                </div>
              </Panel>

              <Panel title="Contato e vendas">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="WhatsApp da loja" htmlFor="s-wa" hint="O número que a IA atende">
                    <Input id="s-wa" inputMode="tel" value={f.whatsapp} onChange={(e) => up({ whatsapp: e.target.value })} placeholder="21999998888" />
                  </Field>
                  <Field label="Outros telefones" htmlFor="s-tels">
                    <Input id="s-tels" value={f.telefones} onChange={(e) => up({ telefones: e.target.value })} placeholder="(21) 3333-4444" />
                  </Field>
                  <Field label="CNPJ (rodapé)" htmlFor="s-cnpj">
                    <Input id="s-cnpj" value={f.cnpj} onChange={(e) => up({ cnpj: e.target.value })} />
                  </Field>
                  <Field label="Pixel da Meta" htmlFor="s-pixel" hint="Mede quem veio dos anúncios">
                    <Input id="s-pixel" value={f.meta_pixel_id} onChange={(e) => up({ meta_pixel_id: e.target.value })} />
                  </Field>
                  <label className="flex items-center gap-2 text-sm text-muted-foreground sm:col-span-2">
                    <Switch checked={f.mostrar_precos} onCheckedChange={(b) => up({ mostrar_precos: b })} /> Mostrar os preços (desligado, aparece "Consulte")
                  </label>
                </div>
              </Panel>

              <Panel title="Condições (3 blocos)">
                <div className="grid gap-3">
                  {f.condicoes.map((c, i) => (
                    <div key={i} className="grid gap-2 rounded-xl border border-border p-3">
                      <Input aria-label={`Título da condição ${i + 1}`} value={c.titulo} onChange={(e) => up({ condicoes: f.condicoes.map((x, j) => (j === i ? { ...x, titulo: e.target.value } : x)) })} />
                      <Textarea aria-label={`Texto da condição ${i + 1}`} rows={2} value={c.texto} onChange={(e) => up({ condicoes: f.condicoes.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)) })} />
                    </div>
                  ))}
                </div>
              </Panel>

              <Panel
                title="Depoimentos de clientes"
                actions={
                  f.depoimentos.length < 9 && (
                    <Button size="sm" variant="outline" onClick={() => up({ depoimentos: [...f.depoimentos, { autor: "", texto: "" }] })}>
                      <Plus /> Depoimento
                    </Button>
                  )
                }
              >
                {f.depoimentos.length === 0 && <p className="text-sm text-muted-foreground">Use comentários reais de clientes (Instagram, Google). Sem depoimento, a seção não aparece.</p>}
                <div className="grid gap-3">
                  {f.depoimentos.map((t, i) => (
                    <div key={i} className="grid gap-2 rounded-xl border border-border p-3">
                      <div className="flex gap-2">
                        <Input aria-label="Nome" placeholder="Nome" value={t.autor} onChange={(e) => up({ depoimentos: f.depoimentos.map((x, j) => (j === i ? { ...x, autor: e.target.value } : x)) })} />
                        <Input aria-label="Instagram" placeholder="@instagram" value={t.handle ?? ""} onChange={(e) => up({ depoimentos: f.depoimentos.map((x, j) => (j === i ? { ...x, handle: e.target.value } : x)) })} />
                        <Button size="icon" variant="ghost" aria-label="Remover depoimento" onClick={() => up({ depoimentos: f.depoimentos.filter((_, j) => j !== i) })}>
                          <Trash2 />
                        </Button>
                      </div>
                      <Textarea aria-label="Depoimento" rows={2} value={t.texto} onChange={(e) => up({ depoimentos: f.depoimentos.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)) })} />
                    </div>
                  ))}
                </div>
              </Panel>

              <Panel title="Domínio próprio" icon={Globe}>
                <div className="grid gap-3">
                  <Field label="Domínio da loja" htmlFor="s-dom" hint="Ex.: sallescar.com.br. Sem domínio, o site fica no endereço da ArranqueIA.">
                    <Input id="s-dom" value={f.dominio} onChange={(e) => up({ dominio: e.target.value })} placeholder="sualoja.com.br" />
                  </Field>
                  <div className="rounded-xl bg-white/[0.03] p-3 text-sm text-muted-foreground">
                    <p className="font-medium text-white">Como apontar</p>
                    <ol className="mt-1 list-decimal space-y-1 pl-5">
                      <li>
                        No Registro.br (ou onde o domínio foi comprado), crie um registro <b className="text-white">{d.dns.tipo}</b> com nome <b className="text-white">{d.dns.nome}</b> apontando para{" "}
                        <button className="text-placa hover:underline" onClick={() => copiar(d.dns.valor)}>
                          {d.dns.valor}
                        </button>
                        .
                      </li>
                      <li>Cadastre o domínio também no painel da hospedagem (Railway › Settings › Domains) para ganhar o cadeado HTTPS.</li>
                      <li>Salve aqui. Em até algumas horas o site abre no domínio da loja.</li>
                    </ol>
                  </div>
                </div>
              </Panel>
            </div>

            <div className="xl:sticky xl:top-4 xl:self-start">
              <Panel
                title="Prévia"
                actions={
                  <div className="flex rounded-lg bg-muted p-0.5">
                    <Button size="sm" variant={tela === "desk" ? "secondary" : "ghost"} onClick={() => setTela("desk")} aria-label="Computador">
                      <Monitor />
                    </Button>
                    <Button size="sm" variant={tela === "cel" ? "secondary" : "ghost"} onClick={() => setTela("cel")} aria-label="Celular">
                      <Smartphone />
                    </Button>
                  </div>
                }
              >
                <p className="-mt-1 mb-3 text-sm text-muted-foreground">Mostra a versão salva. Salve para ver as mudanças.</p>
                <Preview key={`${v}-${tela}`} src={`${d.endereco}?previa=1`} largura={tela === "cel" ? 390 : 1280} />
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Mostra o site na largura real (computador ou celular), reduzido para caber no painel. */
function Preview({ src, largura }: { src: string; largura: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const escala = Math.min(1, w / largura);
  const altura = 760;
  return (
    <div ref={box} className="w-full">
      <div className="mx-auto overflow-hidden rounded-xl border border-border bg-black" style={{ width: largura * escala, height: altura }}>
        <iframe title="Prévia do site da loja" src={src} style={{ width: largura, height: altura / escala, transform: `scale(${escala})`, transformOrigin: "0 0", border: 0 }} />
      </div>
    </div>
  );
}

function Imagem({ label, url, onChange }: { label: string; url: string; onChange: (u: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const m = useMutation({ mutationFn: (f: File) => upload(f) as Promise<{ url: string }>, onSuccess: (r) => onChange(r.url), onError: (e: Error) => toast.error(e.message) });
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium text-white">{label}</span>
      <input
        ref={ref}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) m.mutate(f);
          e.target.value = "";
        }}
      />
      <button onClick={() => ref.current?.click()} className="relative grid aspect-[16/9] place-items-center overflow-hidden rounded-xl border border-dashed border-border bg-white/[0.02] text-sm text-muted-foreground hover:border-brilho/50">
        {url ? <img src={url} alt="" className="absolute inset-0 size-full object-contain p-2" /> : m.isPending ? "Enviando…" : "Enviar imagem"}
      </button>
      {url && (
        <button className="w-fit text-xs text-muted-foreground hover:text-white" onClick={() => onChange("")}>
          Remover
        </button>
      )}
    </div>
  );
}
