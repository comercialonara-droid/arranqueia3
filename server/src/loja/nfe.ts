import crypto from "node:crypto";
import { db } from "./schema.js";
import { fiscalToken, getConfig, type FiscalConfig } from "./config.js";
import { vehicleTitle, stores } from "../db/repos.js";
import { publish } from "../util/bus.js";
import { log } from "../util/log.js";
import type { ClienteVenda, Venda } from "./financeiro.js";
import type { Vehicle } from "../types.js";

/**
 * NF-e de veículo pela API da Focus NFe (https://focusnfe.com.br/doc/).
 * Sem token configurado a loja fica em modo demonstração: nada vai para a SEFAZ.
 */

export type NotaTipo = "saida" | "entrada";
export type NotaStatus = "processando" | "autorizada" | "erro" | "cancelada" | "denegada";

export interface Nota {
  id: number;
  store_id: number;
  tipo: NotaTipo;
  ref: string;
  vehicle_id: string | null;
  venda_id: number | null;
  avaliacao_id: number | null;
  destinatario: string | null;
  valor: number;
  status: NotaStatus;
  ambiente: string;
  demo: number;
  numero: string | null;
  serie: string | null;
  chave: string | null;
  danfe_url: string | null;
  xml_url: string | null;
  mensagem: string | null;
  payload: string;
  retorno: string | null;
  created_at: string;
  updated_at: string;
}

const BASE = { homologacao: "https://homologacao.focusnfe.com.br", producao: "https://api.focusnfe.com.br" } as const;
const onlyDigits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const money = (n: number) => Math.round(n * 100) / 100;

export const notas = {
  list(storeId: number) {
    return db.prepare("SELECT * FROM notas_fiscais WHERE store_id = ? ORDER BY id DESC").all(storeId) as unknown as Nota[];
  },
  get(id: number, storeId: number): Nota | null {
    return (db.prepare("SELECT * FROM notas_fiscais WHERE id = ? AND store_id = ?").get(id, storeId) as unknown as Nota) ?? null;
  },
  update(id: number, p: Partial<Nota>) {
    const keys = Object.keys(p).filter((k) => k !== "id");
    if (!keys.length) return;
    db.prepare(`UPDATE notas_fiscais SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`).run(
      ...keys.map((k) => (p as any)[k] ?? null),
      new Date().toISOString(),
      id,
    );
  },
};

/** O que falta para emitir (mostrado no painel antes de enviar). */
export function pendenciasFiscais(cfg: FiscalConfig) {
  const falta: string[] = [];
  if (onlyDigits(cfg.cnpj).length !== 14) falta.push("CNPJ da loja");
  if (!cfg.inscricao_estadual) falta.push("Inscrição estadual");
  if (!cfg.razao_social) falta.push("Razão social");
  if (!cfg.logradouro || !cfg.numero || !cfg.bairro || !cfg.municipio || !cfg.uf || onlyDigits(cfg.cep).length !== 8) falta.push("Endereço completo da loja");
  return falta;
}

function pendenciasDestinatario(c: ClienteVenda) {
  const falta: string[] = [];
  const doc = onlyDigits(c.doc);
  if (!c.nome) falta.push("nome do cliente");
  if (c.tipo_pessoa === "juridica" ? doc.length !== 14 : doc.length !== 11) falta.push(c.tipo_pessoa === "juridica" ? "CNPJ do cliente" : "CPF do cliente");
  if (!c.logradouro || !c.numero || !c.bairro || !c.municipio || !c.uf || onlyDigits(c.cep).length !== 8) falta.push("endereço completo do cliente");
  return falta;
}

function pendenciasVeiculo(v: Vehicle & { chassi?: string | null; renavam?: string | null; placa?: string | null }) {
  const falta: string[] = [];
  if (!v.chassi) falta.push("chassi do veículo");
  if (!v.renavam) falta.push("Renavam do veículo");
  if (!v.placa) falta.push("placa do veículo");
  return falta;
}

/** Texto dos dados do veículo usado (vai em informações complementares). */
function dadosVeiculo(v: any) {
  return [
    `Veículo: ${vehicleTitle(v)}`,
    v.cor ? `Cor: ${v.cor}` : null,
    v.placa ? `Placa: ${v.placa}` : null,
    v.chassi ? `Chassi: ${v.chassi}` : null,
    v.renavam ? `Renavam: ${v.renavam}` : null,
    v.km != null ? `Km: ${Number(v.km).toLocaleString("pt-BR")}` : null,
    v.combustivel ? `Combustível: ${v.combustivel}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function destinatarioFields(c: ClienteVenda) {
  const doc = onlyDigits(c.doc);
  return {
    nome_destinatario: c.nome,
    ...(c.tipo_pessoa === "juridica" ? { cnpj_destinatario: doc } : { cpf_destinatario: doc }),
    logradouro_destinatario: c.logradouro,
    numero_destinatario: c.numero,
    complemento_destinatario: c.complemento || undefined,
    bairro_destinatario: c.bairro,
    municipio_destinatario: c.municipio,
    uf_destinatario: c.uf,
    cep_destinatario: onlyDigits(c.cep),
    telefone_destinatario: onlyDigits(c.telefone) || undefined,
    email_destinatario: c.email || undefined,
    indicador_inscricao_estadual_destinatario: 9,
  };
}

/** Monta a NF-e no formato JSON da Focus NFe. */
export function montarPayload(cfg: FiscalConfig, tipo: NotaTipo, v: any, cliente: ClienteVenda, valor: number, extra?: { forma?: string }) {
  const simples = cfg.regime_tributario !== "3";
  const cfop = tipo === "saida" ? cfg.cfop_venda : cfg.cfop_entrada;
  const item = {
    numero_item: 1,
    codigo_produto: String(v.id).slice(0, 60),
    descricao: vehicleTitle(v).slice(0, 120),
    cfop,
    codigo_ncm: cfg.ncm_padrao,
    unidade_comercial: "UN",
    quantidade_comercial: 1,
    valor_unitario_comercial: money(valor),
    valor_bruto: money(valor),
    unidade_tributavel: "UN",
    quantidade_tributavel: 1,
    valor_unitario_tributavel: money(valor),
    icms_origem: 0,
    icms_situacao_tributaria: cfg.cst_icms || (simples ? "102" : "41"),
    pis_situacao_tributaria: tipo === "entrada" ? "99" : simples ? "49" : "07",
    cofins_situacao_tributaria: tipo === "entrada" ? "99" : simples ? "49" : "07",
  };
  const info = [dadosVeiculo(v), cfg.info_complementar].filter(Boolean).join(" | ");
  return {
    natureza_operacao: tipo === "saida" ? cfg.natureza_venda : cfg.natureza_entrada,
    data_emissao: new Date().toISOString(),
    tipo_documento: tipo === "saida" ? 1 : 0,
    finalidade_emissao: 1,
    local_destino: cliente.uf && cliente.uf !== cfg.uf ? 2 : 1,
    consumidor_final: 1,
    presenca_comprador: 1,
    cnpj_emitente: onlyDigits(cfg.cnpj),
    inscricao_estadual_emitente: onlyDigits(cfg.inscricao_estadual),
    nome_emitente: cfg.razao_social,
    nome_fantasia_emitente: cfg.nome_fantasia || undefined,
    logradouro_emitente: cfg.logradouro,
    numero_emitente: cfg.numero,
    bairro_emitente: cfg.bairro,
    municipio_emitente: cfg.municipio,
    uf_emitente: cfg.uf,
    cep_emitente: onlyDigits(cfg.cep),
    regime_tributario_emitente: Number(cfg.regime_tributario),
    ...destinatarioFields(cliente),
    serie: cfg.serie || undefined,
    modalidade_frete: 9,
    valor_produtos: money(valor),
    valor_total: money(valor),
    informacoes_adicionais_contribuinte: info,
    formas_pagamento: [{ forma_pagamento: tipo === "entrada" ? "90" : extra?.forma === "a_vista" ? "01" : "99", valor_pagamento: money(valor) }],
    items: [item],
  };
}

async function focus(storeId: number, method: string, path: string, body?: unknown) {
  const cfg = getConfig(storeId, "fiscal");
  const token = fiscalToken(storeId);
  const res = await fetch(`${BASE[cfg.ambiente]}${path}`, {
    method,
    headers: { Authorization: `Basic ${Buffer.from(`${token}:`).toString("base64")}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  return { ok: res.ok, status: res.status, data };
}

/** Chave de 44 dígitos fictícia (modo demonstração), com o dígito verificador certo. */
function chaveDemo(uf: string, cnpj: string, serie: string, numero: number) {
  const cuf: Record<string, string> = { RJ: "33", SP: "35", MG: "31", ES: "32", PR: "41", SC: "42", RS: "43", BA: "29", DF: "53", GO: "52" };
  const d = new Date();
  const base = `${cuf[uf] ?? "33"}${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${(onlyDigits(cnpj) || "00000000000000").padStart(14, "0")}55${serie.padStart(3, "0")}${String(numero).padStart(9, "0")}1${String(crypto.randomInt(1e7, 1e8))}`;
  let peso = 2;
  let soma = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    soma += Number(base[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const dv = soma % 11 < 2 ? 0 : 11 - (soma % 11);
  return base + dv;
}

export interface EmitirInput {
  storeId: number;
  tipo: NotaTipo;
  vehicleId: string;
  cliente: ClienteVenda;
  valor: number;
  vendaId?: number | null;
  avaliacaoId?: number | null;
  forma?: string;
}

/** Valida, monta e envia a nota. Devolve as pendências se faltar dado. */
export async function emitir(inp: EmitirInput): Promise<{ nota?: Nota; pendencias?: string[]; erro?: string }> {
  const cfg = getConfig(inp.storeId, "fiscal");
  const token = fiscalToken(inp.storeId);
  const demo = !token;
  const v = db.prepare("SELECT * FROM vehicles WHERE id = ? AND store_id = ?").get(inp.vehicleId, inp.storeId) as any;
  if (!v) return { erro: "Veículo não encontrado." };
  const pend = [...(demo ? [] : pendenciasFiscais(cfg)), ...pendenciasDestinatario(inp.cliente), ...(demo ? [] : pendenciasVeiculo(v))];
  if (pend.length) return { pendencias: pend };

  const ja = db
    .prepare("SELECT * FROM notas_fiscais WHERE store_id = ? AND tipo = ? AND vehicle_id = ? AND status IN ('processando','autorizada') AND COALESCE(venda_id,0) = ? AND COALESCE(avaliacao_id,0) = ?")
    .get(inp.storeId, inp.tipo, inp.vehicleId, inp.vendaId ?? 0, inp.avaliacaoId ?? 0) as unknown as Nota | undefined;
  if (ja) return { erro: `Já existe uma nota ${ja.status === "autorizada" ? "autorizada" : "em processamento"} para esta operação (nº ${ja.numero ?? "em emissão"}).` };

  const payload = montarPayload(cfg, inp.tipo, v, inp.cliente, inp.valor, { forma: inp.forma });
  const ref = `arr-${inp.storeId}-${inp.tipo}-${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
  const r = db
    .prepare(
      "INSERT INTO notas_fiscais (store_id, tipo, ref, vehicle_id, venda_id, avaliacao_id, destinatario, valor, status, ambiente, demo, payload) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(inp.storeId, inp.tipo, ref, inp.vehicleId, inp.vendaId ?? null, inp.avaliacaoId ?? null, inp.cliente.nome, inp.valor, "processando", demo ? "demonstracao" : cfg.ambiente, demo ? 1 : 0, JSON.stringify(payload));
  const id = Number(r.lastInsertRowid);

  if (demo) {
    const numero = (db.prepare("SELECT COUNT(*) n FROM notas_fiscais WHERE store_id = ? AND demo = 1").get(inp.storeId) as any).n;
    notas.update(id, {
      status: "autorizada",
      numero: String(numero),
      serie: cfg.serie || "1",
      chave: chaveDemo(cfg.uf, cfg.cnpj, cfg.serie || "1", numero),
      danfe_url: `/api/notas/${id}/danfe`,
      xml_url: `/api/notas/${id}/xml`,
      mensagem: "Modo demonstração: nota sem valor fiscal, não enviada à SEFAZ.",
    });
  } else {
    try {
      const res = await focus(inp.storeId, "POST", `/v2/nfe?ref=${encodeURIComponent(ref)}`, payload);
      notas.update(id, { retorno: JSON.stringify(res.data) });
      if (!res.ok) notas.update(id, { status: "erro", mensagem: res.data?.mensagem ?? `A Focus NFe recusou (HTTP ${res.status}).` });
      else await consultar(id, inp.storeId);
    } catch (e) {
      notas.update(id, { status: "erro", mensagem: `Não consegui falar com a Focus NFe: ${(e as Error).message}` });
    }
  }
  publish({ type: "loja", storeId: inp.storeId, area: "notas" });
  return { nota: notas.get(id, inp.storeId)! };
}

/** Atualiza o status de uma nota em processamento. */
export async function consultar(id: number, storeId: number) {
  const n = notas.get(id, storeId);
  if (!n || n.demo) return n;
  const cfg = getConfig(storeId, "fiscal");
  const res = await focus(storeId, "GET", `/v2/nfe/${encodeURIComponent(n.ref)}`);
  const d = res.data ?? {};
  const map: Record<string, NotaStatus> = {
    processando_autorizacao: "processando",
    autorizado: "autorizada",
    cancelado: "cancelada",
    erro_autorizacao: "erro",
    denegado: "denegada",
  };
  const abs = (p?: string) => (p ? (p.startsWith("http") ? p : `${BASE[cfg.ambiente]}${p}`) : null);
  notas.update(id, {
    status: map[d.status] ?? n.status,
    numero: d.numero ?? n.numero,
    serie: d.serie ?? n.serie,
    chave: d.chave_nfe ?? n.chave,
    danfe_url: abs(d.caminho_danfe) ?? n.danfe_url,
    xml_url: abs(d.caminho_xml_nota_fiscal) ?? n.xml_url,
    mensagem: d.mensagem_sefaz ?? d.mensagem ?? n.mensagem,
    retorno: JSON.stringify(d),
  });
  publish({ type: "loja", storeId, area: "notas" });
  return notas.get(id, storeId);
}

export async function cancelar(id: number, storeId: number, justificativa: string) {
  const n = notas.get(id, storeId);
  if (!n) return { erro: "Nota não encontrada." };
  if (n.status !== "autorizada") return { erro: "Só dá para cancelar nota autorizada." };
  if (justificativa.trim().length < 15) return { erro: "A justificativa precisa ter pelo menos 15 caracteres." };
  if (n.demo) {
    notas.update(id, { status: "cancelada", mensagem: `Cancelada (demonstração): ${justificativa}` });
  } else {
    const res = await focus(storeId, "DELETE", `/v2/nfe/${encodeURIComponent(n.ref)}`, { justificativa });
    if (!res.ok || (res.data?.status && res.data.status !== "cancelado")) return { erro: res.data?.mensagem_sefaz ?? res.data?.mensagem ?? "A SEFAZ não aceitou o cancelamento." };
    notas.update(id, { status: "cancelada", mensagem: res.data?.mensagem_sefaz ?? "Cancelada", retorno: JSON.stringify(res.data) });
  }
  publish({ type: "loja", storeId, area: "notas" });
  return { nota: notas.get(id, storeId) };
}

/** Roda pelo agendador: consulta as notas que ainda estão processando na SEFAZ. */
export async function notasTick() {
  const pend = db.prepare("SELECT id, store_id FROM notas_fiscais WHERE status = 'processando' AND demo = 0 AND created_at > ?").all(new Date(Date.now() - 2 * 86_400_000).toISOString()) as any[];
  for (const p of pend) {
    try {
      await consultar(p.id, p.store_id);
    } catch (e) {
      log.warn("consulta de NF-e falhou", { id: p.id, err: (e as Error).message });
    }
  }
}

export function clienteDaVenda(v: Venda): ClienteVenda {
  return v.cliente;
}

// ───────── DANFE e XML do modo demonstração ─────────

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function danfeDemo(n: Nota) {
  const p = JSON.parse(n.payload);
  const item = p.items[0];
  const chave = (n.chave ?? "").replace(/(\d{4})/g, "$1 ").trim();
  const dest = p.cpf_destinatario ? `CPF ${p.cpf_destinatario}` : `CNPJ ${p.cnpj_destinatario}`;
  const loja = stores.get(n.store_id)?.nome ?? "";
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>DANFE ${esc(n.numero)} · demonstração</title>
<style>
@page{size:A4;margin:10mm}*{box-sizing:border-box}body{font:11px/1.35 Arial,Helvetica,sans-serif;color:#111;margin:0;padding:16px;max-width:820px;margin:auto;position:relative}
.wm{position:fixed;inset:0;display:grid;place-items:center;pointer-events:none;font:800 64px Arial;color:rgba(200,0,0,.10);transform:rotate(-24deg);text-align:center}
.box{border:1px solid #111;padding:6px 8px}.row{display:grid;gap:0}.row>.box{border-top:0}.row>.box+.box{border-left:0}
small{display:block;font-size:8.5px;text-transform:uppercase;color:#444}b{font-size:12px}h1{font-size:16px;margin:0}
table{width:100%;border-collapse:collapse;margin-top:6px}th,td{border:1px solid #111;padding:4px 6px;text-align:left;font-size:10.5px}th{font-size:8.5px;text-transform:uppercase;background:#f2f2f2}
.alert{background:#fde8e8;border:1px solid #c00;color:#900;padding:6px 8px;font-weight:700;margin-bottom:8px;text-align:center}
.print{position:fixed;right:16px;top:16px;font:600 13px Arial;padding:8px 14px;border-radius:6px;border:0;background:#111;color:#fff;cursor:pointer}@media print{.print{display:none}}
</style></head><body><div class="wm">SEM VALOR FISCAL<br>DEMONSTRAÇÃO</div><button class="print" onclick="print()">Imprimir</button>
<div class="alert">DOCUMENTO DE DEMONSTRAÇÃO · SEM VALOR FISCAL · NÃO FOI ENVIADO À SEFAZ</div>
<div class="row" style="grid-template-columns:1.4fr 1fr 1.6fr">
<div class="box" style="border-top:1px solid #111"><h1>${esc(p.nome_emitente || loja)}</h1>${esc(p.logradouro_emitente ?? "")} ${esc(p.numero_emitente ?? "")} · ${esc(p.bairro_emitente ?? "")}<br>${esc(p.municipio_emitente ?? "")} - ${esc(p.uf_emitente ?? "")} · CEP ${esc(p.cep_emitente ?? "")}</div>
<div class="box" style="border-top:1px solid #111;text-align:center"><b style="font-size:15px">DANFE</b><br>Documento auxiliar da NF-e<br>${p.tipo_documento === 0 ? "0 - ENTRADA" : "1 - SAÍDA"}<br><b>Nº ${esc(n.numero)} · Série ${esc(n.serie)}</b></div>
<div class="box" style="border-top:1px solid #111"><small>Chave de acesso</small><b style="font-size:11px;letter-spacing:.5px">${esc(chave)}</b><small style="margin-top:6px">Protocolo de autorização</small>Demonstração</div>
</div>
<div class="row" style="grid-template-columns:2fr 1fr 1fr"><div class="box"><small>Natureza da operação</small>${esc(p.natureza_operacao)}</div><div class="box"><small>CNPJ</small>${esc(p.cnpj_emitente)}</div><div class="box"><small>Inscrição estadual</small>${esc(p.inscricao_estadual_emitente)}</div></div>
<p style="margin:10px 0 2px;font-weight:700">DESTINATÁRIO / REMETENTE</p>
<div class="row" style="grid-template-columns:2fr 1fr 1fr"><div class="box" style="border-top:1px solid #111"><small>Nome / razão social</small>${esc(p.nome_destinatario)}</div><div class="box" style="border-top:1px solid #111"><small>CPF / CNPJ</small>${esc(dest)}</div><div class="box" style="border-top:1px solid #111"><small>Data de emissão</small>${new Date(p.data_emissao).toLocaleDateString("pt-BR")}</div></div>
<div class="row" style="grid-template-columns:2fr 1fr .5fr 1fr"><div class="box"><small>Endereço</small>${esc(p.logradouro_destinatario)}, ${esc(p.numero_destinatario)} · ${esc(p.bairro_destinatario)}</div><div class="box"><small>Município</small>${esc(p.municipio_destinatario)}</div><div class="box"><small>UF</small>${esc(p.uf_destinatario)}</div><div class="box"><small>CEP</small>${esc(p.cep_destinatario)}</div></div>
<p style="margin:10px 0 2px;font-weight:700">PRODUTO</p>
<table><tr><th>Código</th><th>Descrição</th><th>NCM</th><th>CST</th><th>CFOP</th><th>Un</th><th>Qtd</th><th>Valor unit.</th><th>Valor total</th></tr>
<tr><td>${esc(item.codigo_produto)}</td><td>${esc(item.descricao)}</td><td>${esc(item.codigo_ncm)}</td><td>${esc(item.icms_situacao_tributaria)}</td><td>${esc(item.cfop)}</td><td>UN</td><td>1</td><td>${brl(item.valor_unitario_comercial)}</td><td>${brl(item.valor_bruto)}</td></tr></table>
<div class="row" style="grid-template-columns:1fr 1fr;margin-top:8px"><div class="box" style="border-top:1px solid #111"><small>Valor total dos produtos</small><b>${brl(p.valor_produtos)}</b></div><div class="box" style="border-top:1px solid #111"><small>Valor total da nota</small><b>${brl(p.valor_total)}</b></div></div>
<p style="margin:10px 0 2px;font-weight:700">DADOS ADICIONAIS</p><div class="box">${esc(p.informacoes_adicionais_contribuinte)}</div>
</body></html>`;
}

export function xmlDemo(n: Nota) {
  const p = JSON.parse(n.payload);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- DEMONSTRAÇÃO: arquivo sem valor fiscal, não enviado à SEFAZ -->
<nfeProc versao="4.00"><NFe><infNFe Id="NFe${esc(n.chave)}" versao="4.00">
<ide><natOp>${esc(p.natureza_operacao)}</natOp><mod>55</mod><serie>${esc(n.serie)}</serie><nNF>${esc(n.numero)}</nNF><tpNF>${p.tipo_documento}</tpNF><tpAmb>2</tpAmb></ide>
<emit><CNPJ>${esc(p.cnpj_emitente)}</CNPJ><xNome>${esc(p.nome_emitente)}</xNome><IE>${esc(p.inscricao_estadual_emitente)}</IE></emit>
<dest>${p.cpf_destinatario ? `<CPF>${esc(p.cpf_destinatario)}</CPF>` : `<CNPJ>${esc(p.cnpj_destinatario)}</CNPJ>`}<xNome>${esc(p.nome_destinatario)}</xNome></dest>
<det nItem="1"><prod><cProd>${esc(p.items[0].codigo_produto)}</cProd><xProd>${esc(p.items[0].descricao)}</xProd><NCM>${esc(p.items[0].codigo_ncm)}</NCM><CFOP>${esc(p.items[0].cfop)}</CFOP><vProd>${p.items[0].valor_bruto.toFixed(2)}</vProd></prod></det>
<total><ICMSTot><vProd>${Number(p.valor_produtos).toFixed(2)}</vProd><vNF>${Number(p.valor_total).toFixed(2)}</vNF></ICMSTot></total>
<infAdic><infCpl>${esc(p.informacoes_adicionais_contribuinte)}</infCpl></infAdic>
</infNFe></NFe></nfeProc>`;
}

