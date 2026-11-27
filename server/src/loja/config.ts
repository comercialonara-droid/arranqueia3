import { db } from "./schema.js";
import { decrypt, encrypt } from "../util/crypto.js";

export interface FilaConfig {
  ativa: boolean;
  /** minutos que o vendedor tem para assumir o lead antes de passar para o próximo */
  prazo_aceite_min: number;
  repassar_automatico: boolean;
  /** depois de quantos repasses o lead vai para o gerente */
  max_repasses: number;
  /** quem volta para o fim da fila quando deixa o prazo passar */
  penalizar_quem_perde: boolean;
}

export interface SiteConfig {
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

export interface FiscalConfig {
  provedor: "focusnfe";
  ambiente: "homologacao" | "producao";
  token_enc: string | null;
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

export const defaults = {
  fila: {
    ativa: true,
    prazo_aceite_min: 5,
    repassar_automatico: true,
    max_repasses: 3,
    penalizar_quem_perde: true,
  } as FilaConfig,
  site: {
    ativo: true,
    dominio: "",
    cor_destaque: "#f5c400",
    logo_url: "",
    hero_url: "",
    titulo: "Seu próximo veículo começa aqui.",
    subtitulo: "Veículos selecionados, revisados e com procedência. Financiamos com e sem entrada.",
    chamada_topo: "Compra, venda e financiamento",
    sobre: "",
    whatsapp: "",
    telefones: "",
    cnpj: "",
    condicoes: [
      { titulo: "Com ou sem entrada", texto: "Financiamos o seu veículo com ou sem entrada, sujeito à análise de crédito." },
      { titulo: "Seu usado na troca", texto: "Avaliamos o seu veículo na hora e usamos como parte do pagamento." },
      { titulo: "Revisados e com garantia", texto: "Veículos de procedência, revisados e entregues com garantia." },
    ],
    depoimentos: [],
    mostrar_precos: true,
    meta_pixel_id: "",
  } as SiteConfig,
  fiscal: {
    provedor: "focusnfe",
    ambiente: "homologacao",
    token_enc: null,
    cnpj: "",
    inscricao_estadual: "",
    razao_social: "",
    nome_fantasia: "",
    regime_tributario: "1",
    logradouro: "",
    numero: "",
    bairro: "",
    municipio: "",
    uf: "RJ",
    cep: "",
    serie: "1",
    ncm_padrao: "87032310",
    cfop_venda: "5102",
    cfop_entrada: "1102",
    natureza_venda: "Venda de veículo usado",
    natureza_entrada: "Compra de veículo usado",
    cst_icms: "102",
    info_complementar: "",
  } as FiscalConfig,
};
type Chave = keyof typeof defaults;
type Of<K extends Chave> = (typeof defaults)[K];

const cache = new Map<string, unknown>();

export function getConfig<K extends Chave>(storeId: number, chave: K): Of<K> {
  const k = `${storeId}:${chave}`;
  if (cache.has(k)) return cache.get(k) as Of<K>;
  const r = db.prepare("SELECT valor FROM loja_config WHERE store_id = ? AND chave = ?").get(storeId, chave) as { valor: string } | undefined;
  let saved: Record<string, unknown> = {};
  try {
    saved = r ? JSON.parse(r.valor) : {};
  } catch {
    saved = {};
  }
  const v = { ...defaults[chave], ...saved } as Of<K>;
  cache.set(k, v);
  return v;
}

export function setConfig<K extends Chave>(storeId: number, chave: K, patch: Partial<Of<K>>): Of<K> {
  const v = { ...getConfig(storeId, chave), ...patch } as Of<K>;
  if (chave === "site") (v as SiteConfig).dominio = normDomain((v as SiteConfig).dominio ?? "");
  db.prepare(
    "INSERT INTO loja_config (store_id, chave, valor, updated_at) VALUES (?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(store_id, chave) DO UPDATE SET valor = excluded.valor, updated_at = excluded.updated_at",
  ).run(storeId, chave, JSON.stringify(v));
  cache.set(`${storeId}:${chave}`, v);
  if (chave === "site") dominioCache = null;
  return v;
}

/** Configuração fiscal sem o token (o painel só vê se existe). */
export function fiscalPublic(storeId: number) {
  const { token_enc, ...rest } = getConfig(storeId, "fiscal");
  return { ...rest, token_configurado: Boolean(token_enc) };
}
export function fiscalToken(storeId: number): string | null {
  return decrypt(getConfig(storeId, "fiscal").token_enc);
}
export function setFiscalToken(storeId: number, token: string | null) {
  setConfig(storeId, "fiscal", { token_enc: token ? encrypt(token) : null });
}

// domínio próprio → loja (para o site responder no endereço da loja)
let dominioCache: Map<string, number> | null = null;
export function storeByDomain(host: string): number | null {
  if (!dominioCache) {
    dominioCache = new Map();
    const rows = db.prepare("SELECT store_id, valor FROM loja_config WHERE chave = 'site'").all() as { store_id: number; valor: string }[];
    for (const r of rows) {
      try {
        const d = normDomain(JSON.parse(r.valor).dominio ?? "");
        if (d) {
          dominioCache.set(d, r.store_id);
          dominioCache.set(`www.${d}`, r.store_id);
        }
      } catch {
        /* ignora */
      }
    }
  }
  return dominioCache.get(normDomain(host)) ?? null;
}
export function normDomain(d: string) {
  return d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "").replace(/^www\./, "");
}
export function resetConfigCache() {
  cache.clear();
  dominioCache = null;
}
