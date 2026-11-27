import { db } from "./schema.js";
import { custos } from "./financeiro.js";
import { vehicles } from "../db/repos.js";
import { publish } from "../util/bus.js";

export const CHECKLIST = [
  { id: "lataria", label: "Lataria e alinhamento das peças" },
  { id: "pintura", label: "Pintura (retoques, diferença de tom)" },
  { id: "vidros", label: "Vidros, faróis e lanternas" },
  { id: "pneus", label: "Pneus e estepe" },
  { id: "suspensao", label: "Suspensão e direção" },
  { id: "freios", label: "Freios" },
  { id: "motor", label: "Motor (barulho, vazamento, fumaça)" },
  { id: "cambio", label: "Câmbio e embreagem" },
  { id: "interior", label: "Interior e bancos" },
  { id: "ar", label: "Ar-condicionado" },
  { id: "eletrica", label: "Parte elétrica e painel" },
  { id: "chave", label: "Chave reserva e manual" },
  { id: "revisoes", label: "Histórico de revisões" },
  { id: "documento", label: "Documentação, multas e débitos" },
  { id: "sinistro", label: "Sem passagem por leilão ou sinistro" },
] as const;
export type CheckValor = "ok" | "atencao" | "ruim" | "na";

export interface Avaliacao {
  id: number;
  store_id: number;
  contact_id: number | null;
  avaliador_id: number | null;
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
  checklist: Record<string, CheckValor>;
  fotos: { url: string }[];
  fipe: number | null;
  fipe_codigo: string | null;
  media_anuncios: number | null;
  custos: { descricao: string; valor: number }[];
  margem: number | null;
  valor_sugerido: number | null;
  valor_ofertado: number | null;
  assinatura: string | null;
  assinado_em: string | null;
  status: "rascunho" | "ofertada" | "aceita" | "recusada" | "comprada";
  observacoes: string | null;
  vehicle_id: string | null;
  created_at: string;
  updated_at: string;
}

const J = ["checklist", "fotos", "custos"] as const;
function map(r: any): Avaliacao | null {
  if (!r) return null;
  const o: any = { ...r };
  for (const k of J) o[k] = JSON.parse(r[k] || (k === "checklist" ? "{}" : "[]"));
  return o;
}

/**
 * Valor sugerido para comprar o usado: parte da referência de mercado
 * (média entre FIPE e anúncios, ou a que existir), tira os custos previstos
 * e a margem que a loja quer ganhar na revenda.
 */
export function valorSugerido(a: Pick<Avaliacao, "fipe" | "media_anuncios" | "custos" | "margem" | "checklist">) {
  const refs = [a.fipe, a.media_anuncios].filter((x): x is number => !!x && x > 0);
  if (!refs.length) return null;
  const referencia = refs.reduce((x, y) => x + y, 0) / refs.length;
  const custosPrev = (a.custos ?? []).reduce((x, c) => x + (Number(c.valor) || 0), 0);
  // cada item "ruim" sem custo lançado tira 1,5% de segurança
  const ruins = Object.values(a.checklist ?? {}).filter((v) => v === "ruim").length;
  const risco = referencia * 0.015 * ruins;
  const margem = a.margem ?? referencia * 0.12;
  return Math.max(0, Math.round((referencia - custosPrev - margem - risco) / 100) * 100);
}

export const avaliacoes = {
  list(storeId: number) {
    return (
      db
        .prepare("SELECT a.*, u.nome AS avaliador FROM avaliacoes a LEFT JOIN users u ON u.id = a.avaliador_id WHERE a.store_id = ? ORDER BY a.id DESC")
        .all(storeId) as any[]
    ).map((r) => ({ ...map(r)!, avaliador: r.avaliador, assinatura: r.assinatura ? true : null }));
  },
  get(id: number, storeId: number) {
    return map(db.prepare("SELECT * FROM avaliacoes WHERE id = ? AND store_id = ?").get(id, storeId));
  },
  save(storeId: number, data: Partial<Avaliacao>, id?: number, userId?: number | null): Avaliacao {
    const cur = id ? avaliacoes.get(id, storeId) : null;
    if (id && !cur) throw new Error("Avaliação não encontrada.");
    const m: any = { ...(cur ?? {}), ...data };
    m.valor_sugerido = valorSugerido(m);
    m.status = m.status ?? "rascunho";
    const cols = [
      "contact_id",
      "cliente_nome",
      "cliente_telefone",
      "placa",
      "marca",
      "modelo",
      "versao",
      "ano_fab",
      "ano_modelo",
      "km",
      "cor",
      "combustivel",
      "checklist",
      "fotos",
      "fipe",
      "fipe_codigo",
      "media_anuncios",
      "custos",
      "margem",
      "valor_sugerido",
      "valor_ofertado",
      "status",
      "observacoes",
    ];
    const vals = cols.map((k) => (J.includes(k as any) ? JSON.stringify(m[k] ?? (k === "checklist" ? {} : [])) : m[k] ?? null));
    if (cur) {
      db.prepare(`UPDATE avaliacoes SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`).run(...vals, new Date().toISOString(), cur.id);
      publish({ type: "loja", storeId, area: "avaliacoes" });
      return avaliacoes.get(cur.id, storeId)!;
    }
    const r = db
      .prepare(`INSERT INTO avaliacoes (store_id, avaliador_id, ${cols.join(", ")}) VALUES (?,?,${cols.map(() => "?").join(",")})`)
      .run(storeId, userId ?? null, ...vals);
    publish({ type: "loja", storeId, area: "avaliacoes" });
    return avaliacoes.get(Number(r.lastInsertRowid), storeId)!;
  },
  assinar(id: number, storeId: number, assinatura: string) {
    db.prepare("UPDATE avaliacoes SET assinatura = ?, assinado_em = ?, status = CASE WHEN status IN ('rascunho','ofertada') THEN 'aceita' ELSE status END WHERE id = ? AND store_id = ?").run(
      assinatura,
      new Date().toISOString(),
      id,
      storeId,
    );
    return avaliacoes.get(id, storeId);
  },
  remove(id: number, storeId: number) {
    db.prepare("DELETE FROM avaliacoes WHERE id = ? AND store_id = ?").run(id, storeId);
  },
  /** A loja comprou o usado: entra no estoque com o valor pago como custo de compra. */
  comprar(id: number, storeId: number, valor: number, lancar: boolean) {
    const a = avaliacoes.get(id, storeId);
    if (!a) throw new Error("Avaliação não encontrada.");
    if (a.vehicle_id) return { avaliacao: a, vehicle_id: a.vehicle_id };
    const vid = `AV${id}${Date.now().toString(36).slice(-4).toUpperCase()}`;
    vehicles.upsert({
      id: vid,
      store_id: storeId,
      marca: a.marca,
      modelo: a.modelo,
      versao: a.versao,
      ano_fab: a.ano_fab,
      ano_modelo: a.ano_modelo,
      km: a.km,
      cor: a.cor,
      combustivel: a.combustivel,
      fipe: a.fipe,
      fotos: a.fotos.map((f) => ({ url: f.url })),
      status: "reservado",
    } as any);
    const hoje = new Date().toISOString().slice(0, 10);
    db.prepare("UPDATE vehicles SET placa = ?, entrada_em = ? WHERE id = ?").run(a.placa, hoje, vid);
    custos.add(storeId, vid, { tipo: "compra", descricao: `Compra de ${a.cliente_nome ?? "cliente"} (avaliação ${id})`, valor, data: hoje, lancar, pago: false });
    for (const c of a.custos) if (c.valor > 0) custos.add(storeId, vid, { tipo: "preparacao", descricao: `${c.descricao} (previsto na avaliação)`, valor: c.valor, data: hoje, lancar: false });
    db.prepare("UPDATE avaliacoes SET status = 'comprada', vehicle_id = ?, valor_ofertado = COALESCE(valor_ofertado, ?), updated_at = ? WHERE id = ?").run(vid, valor, new Date().toISOString(), id);
    publish({ type: "loja", storeId, area: "avaliacoes" });
    return { avaliacao: avaliacoes.get(id, storeId)!, vehicle_id: vid };
  },
};

// ───────── FIPE (API pública da Parallelum, com cache) ─────────

const FIPE = "https://parallelum.com.br/fipe/api/v1";
const fipeCache = new Map<string, { at: number; data: unknown }>();
export async function fipe(path: string) {
  const hit = fipeCache.get(path);
  if (hit && Date.now() - hit.at < 12 * 3600_000) return hit.data;
  const res = await fetch(`${FIPE}${path}`, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`FIPE respondeu ${res.status}`);
  const data = await res.json();
  fipeCache.set(path, { at: Date.now(), data });
  return data;
}
