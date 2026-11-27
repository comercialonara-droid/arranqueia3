import { db } from "./schema.js";
import { contacts, events, leads, vehicles, vehicleTitle } from "../db/repos.js";
import { decrypt, encrypt } from "../util/crypto.js";
import { publish } from "../util/bus.js";

const today = () => new Date().toISOString().slice(0, 10);
const num = (v: unknown) => (v == null ? 0 : Number(v));
const parse = <T,>(s: string | null | undefined, fb: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : fb;
  } catch {
    return fb;
  }
};

// ───────── plano de contas ─────────

export const CATEGORIAS = {
  receita: [
    { id: "venda_veiculo", label: "Venda de veículos" },
    { id: "retorno_financiamento", label: "Retorno de financiamento" },
    { id: "servicos", label: "Serviços e despachante" },
    { id: "outras_receitas", label: "Outras receitas" },
  ],
  despesa: [
    { id: "compra_veiculo", label: "Compra de veículos" },
    { id: "preparacao", label: "Preparação e oficina" },
    { id: "despachante", label: "Despachante e documentação" },
    { id: "comissao", label: "Comissões" },
    { id: "marketing", label: "Marketing e anúncios" },
    { id: "aluguel", label: "Aluguel e condomínio" },
    { id: "folha", label: "Salários e encargos" },
    { id: "impostos", label: "Impostos e taxas" },
    { id: "contas_fixas", label: "Água, luz, internet e telefone" },
    { id: "outras_despesas", label: "Outras despesas" },
  ],
} as const;
const CAT_IDS = [...CATEGORIAS.receita, ...CATEGORIAS.despesa].map((c) => c.id) as string[];
export const catLabel = (id: string) => [...CATEGORIAS.receita, ...CATEGORIAS.despesa].find((c) => c.id === id)?.label ?? id;

// custos do veículo e a categoria do financeiro que cada um vira
export const CUSTO_TIPOS = [
  { id: "compra", label: "Compra", categoria: "compra_veiculo" },
  { id: "preparacao", label: "Preparação", categoria: "preparacao" },
  { id: "despachante", label: "Despachante", categoria: "despachante" },
  { id: "comissao", label: "Comissão", categoria: "comissao" },
  { id: "outros", label: "Outros", categoria: "outras_despesas" },
] as const;
export type CustoTipo = (typeof CUSTO_TIPOS)[number]["id"];

// ───────── lançamentos (contas a pagar e a receber) ─────────

export interface Lancamento {
  id: number;
  store_id: number;
  tipo: "receita" | "despesa";
  categoria: string;
  descricao: string;
  valor: number;
  vencimento: string;
  pago_em: string | null;
  conta: string | null;
  vehicle_id: string | null;
  venda_id: number | null;
  fitid: string | null;
  created_at: string;
}

export const lancamentos = {
  CAT_IDS,
  list(storeId: number, f: { de?: string; ate?: string; tipo?: string; status?: string } = {}) {
    const w = ["store_id = ?"];
    const a: unknown[] = [storeId];
    if (f.de) (w.push("vencimento >= ?"), a.push(f.de));
    if (f.ate) (w.push("vencimento <= ?"), a.push(f.ate));
    if (f.tipo) (w.push("tipo = ?"), a.push(f.tipo));
    if (f.status === "pago") w.push("pago_em IS NOT NULL");
    if (f.status === "aberto") w.push("pago_em IS NULL");
    if (f.status === "atrasado") (w.push("pago_em IS NULL AND vencimento < ?"), a.push(today()));
    return db.prepare(`SELECT * FROM lancamentos WHERE ${w.join(" AND ")} ORDER BY vencimento DESC, id DESC`).all(...(a as any[])) as unknown as Lancamento[];
  },
  get(id: number, storeId: number) {
    return (db.prepare("SELECT * FROM lancamentos WHERE id = ? AND store_id = ?").get(id, storeId) as unknown as Lancamento) ?? null;
  },
  create(storeId: number, l: Omit<Lancamento, "id" | "store_id" | "created_at" | "fitid" | "conta" | "vehicle_id" | "venda_id" | "pago_em"> & Partial<Lancamento>) {
    const r = db
      .prepare("INSERT INTO lancamentos (store_id, tipo, categoria, descricao, valor, vencimento, pago_em, conta, vehicle_id, venda_id, fitid) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(storeId, l.tipo, l.categoria, l.descricao, Math.abs(l.valor), l.vencimento, l.pago_em ?? null, l.conta ?? null, l.vehicle_id ?? null, l.venda_id ?? null, l.fitid ?? null);
    return lancamentos.get(Number(r.lastInsertRowid), storeId)!;
  },
  update(id: number, storeId: number, p: Partial<Lancamento>) {
    const cur = lancamentos.get(id, storeId);
    if (!cur) return null;
    const m = { ...cur, ...p };
    db.prepare("UPDATE lancamentos SET tipo=?, categoria=?, descricao=?, valor=?, vencimento=?, pago_em=?, conta=?, fitid=? WHERE id = ? AND store_id = ?").run(
      m.tipo,
      m.categoria,
      m.descricao,
      Math.abs(m.valor),
      m.vencimento,
      m.pago_em ?? null,
      m.conta ?? null,
      m.fitid ?? null,
      id,
      storeId,
    );
    return lancamentos.get(id, storeId);
  },
  remove(id: number, storeId: number) {
    db.prepare("UPDATE veiculo_custos SET lancamento_id = NULL WHERE lancamento_id = ? AND store_id = ?").run(id, storeId);
    db.prepare("DELETE FROM lancamentos WHERE id = ? AND store_id = ?").run(id, storeId);
  },
  resumo(storeId: number) {
    const h = today();
    const q = (sql: string, ...a: unknown[]) => num((db.prepare(sql).get(storeId, ...(a as any[])) as any).v);
    return {
      a_receber: q("SELECT SUM(valor) v FROM lancamentos WHERE store_id = ? AND tipo='receita' AND pago_em IS NULL"),
      a_pagar: q("SELECT SUM(valor) v FROM lancamentos WHERE store_id = ? AND tipo='despesa' AND pago_em IS NULL"),
      atrasado_receber: q("SELECT SUM(valor) v FROM lancamentos WHERE store_id = ? AND tipo='receita' AND pago_em IS NULL AND vencimento < ?", h),
      atrasado_pagar: q("SELECT SUM(valor) v FROM lancamentos WHERE store_id = ? AND tipo='despesa' AND pago_em IS NULL AND vencimento < ?", h),
      saldo_realizado: q("SELECT SUM(CASE WHEN tipo='receita' THEN valor ELSE -valor END) v FROM lancamentos WHERE store_id = ? AND pago_em IS NOT NULL"),
      saldo_mes: q("SELECT SUM(CASE WHEN tipo='receita' THEN valor ELSE -valor END) v FROM lancamentos WHERE store_id = ? AND pago_em IS NOT NULL AND substr(pago_em,1,7) = ?", h.slice(0, 7)),
    };
  },
};

/** Fluxo de caixa por mês: realizado (pago) e previsto (em aberto). */
export function fluxoDeCaixa(storeId: number, meses = 6) {
  const out: { mes: string; entradas: number; saidas: number; previsto_entradas: number; previsto_saidas: number; saldo: number }[] = [];
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - (meses - 1));
  for (let i = 0; i < meses + 2; i++) {
    const mes = d.toISOString().slice(0, 7);
    const r = db
      .prepare(
        `SELECT
          SUM(CASE WHEN tipo='receita' AND pago_em IS NOT NULL AND substr(pago_em,1,7)=? THEN valor ELSE 0 END) AS e,
          SUM(CASE WHEN tipo='despesa' AND pago_em IS NOT NULL AND substr(pago_em,1,7)=? THEN valor ELSE 0 END) AS s,
          SUM(CASE WHEN tipo='receita' AND pago_em IS NULL AND substr(vencimento,1,7)=? THEN valor ELSE 0 END) AS pe,
          SUM(CASE WHEN tipo='despesa' AND pago_em IS NULL AND substr(vencimento,1,7)=? THEN valor ELSE 0 END) AS ps
         FROM lancamentos WHERE store_id = ?`,
      )
      .get(mes, mes, mes, mes, storeId) as any;
    out.push({ mes, entradas: num(r.e), saidas: num(r.s), previsto_entradas: num(r.pe), previsto_saidas: num(r.ps), saldo: num(r.e) - num(r.s) });
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}

// ───────── custos por veículo e lucro ─────────

export interface Custo {
  id: number;
  store_id: number;
  vehicle_id: string;
  tipo: CustoTipo;
  descricao: string | null;
  valor: number;
  data: string;
  lancamento_id: number | null;
}

export const custos = {
  list(storeId: number, vehicleId: string) {
    return db.prepare("SELECT * FROM veiculo_custos WHERE store_id = ? AND vehicle_id = ? ORDER BY data, id").all(storeId, vehicleId) as unknown as Custo[];
  },
  add(storeId: number, vehicleId: string, c: { tipo: CustoTipo; descricao?: string | null; valor: number; data?: string; lancar?: boolean; pago?: boolean }) {
    const v = vehicles.get(vehicleId, storeId);
    if (!v) throw new Error("Veículo não encontrado.");
    const data = c.data ?? today();
    let lancId: number | null = null;
    if (c.lancar) {
      const tipo = CUSTO_TIPOS.find((t) => t.id === c.tipo)!;
      lancId = lancamentos.create(storeId, {
        tipo: "despesa",
        categoria: tipo.categoria,
        descricao: `${tipo.label}: ${vehicleTitle(v)}${c.descricao ? ` (${c.descricao})` : ""}`,
        valor: c.valor,
        vencimento: data,
        pago_em: c.pago ? data : null,
        vehicle_id: vehicleId,
      }).id;
    }
    const r = db
      .prepare("INSERT INTO veiculo_custos (store_id, vehicle_id, tipo, descricao, valor, data, lancamento_id) VALUES (?,?,?,?,?,?,?)")
      .run(storeId, vehicleId, c.tipo, c.descricao ?? null, Math.abs(c.valor), data, lancId);
    return db.prepare("SELECT * FROM veiculo_custos WHERE id = ?").get(Number(r.lastInsertRowid)) as unknown as Custo;
  },
  remove(storeId: number, id: number) {
    const c = db.prepare("SELECT * FROM veiculo_custos WHERE id = ? AND store_id = ?").get(id, storeId) as unknown as Custo | undefined;
    if (!c) return;
    if (c.lancamento_id) db.prepare("DELETE FROM lancamentos WHERE id = ? AND store_id = ? AND pago_em IS NULL").run(c.lancamento_id, storeId);
    db.prepare("DELETE FROM veiculo_custos WHERE id = ?").run(id);
  },
  total(storeId: number, vehicleId: string) {
    return num((db.prepare("SELECT SUM(valor) v FROM veiculo_custos WHERE store_id = ? AND vehicle_id = ?").get(storeId, vehicleId) as any).v);
  },
};

const diasEntre = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000));

/** Lucro de cada veículo: vendido (valor real) ou em estoque (lucro esperado pelo preço anunciado). */
export function lucroPorVeiculo(storeId: number) {
  const vs = db.prepare("SELECT * FROM vehicles WHERE store_id = ? ORDER BY COALESCE(vendido_em, entrada_em) DESC").all(storeId) as any[];
  const vendasAtivas = new Map(
    (db.prepare("SELECT vehicle_id, valor_venda, data, comissao FROM vendas WHERE store_id = ? AND status = 'ativa'").all(storeId) as any[]).map((v) => [v.vehicle_id, v]),
  );
  const porTipo = db.prepare("SELECT vehicle_id, tipo, SUM(valor) AS v FROM veiculo_custos WHERE store_id = ? GROUP BY vehicle_id, tipo").all(storeId) as any[];
  const c = new Map<string, Record<string, number>>();
  for (const r of porTipo) c.set(r.vehicle_id, { ...(c.get(r.vehicle_id) ?? {}), [r.tipo]: num(r.v) });
  return vs.map((v) => {
    const k = c.get(v.id) ?? {};
    const custo = Object.values(k).reduce((a, b) => a + b, 0);
    const venda = vendasAtivas.get(v.id);
    const receita = venda ? num(venda.valor_venda) : num(v.preco_promocional || v.preco);
    const lucro = receita - custo;
    const fim = venda?.data ?? today();
    return {
      id: v.id,
      titulo: vehicleTitle(v),
      placa: v.placa,
      status: v.status,
      entrada_em: v.entrada_em,
      vendido_em: venda?.data ?? null,
      dias: v.entrada_em ? diasEntre(v.entrada_em, fim) : null,
      custos: { compra: k.compra ?? 0, preparacao: k.preparacao ?? 0, despachante: k.despachante ?? 0, comissao: k.comissao ?? 0, outros: k.outros ?? 0, total: custo },
      receita,
      realizado: Boolean(venda),
      lucro,
      margem_pct: receita ? Math.round((lucro / receita) * 1000) / 10 : null,
      sem_custo: custo === 0,
    };
  });
}

/** Painel do estoque: idade, parados há mais de 60 dias e preço contra a FIPE. */
export function painelEstoque(storeId: number) {
  const vs = db.prepare("SELECT * FROM vehicles WHERE store_id = ? AND status != 'vendido'").all(storeId) as any[];
  const h = today();
  const itens = vs.map((v) => {
    const preco = num(v.preco_promocional || v.preco);
    const dias = v.entrada_em ? diasEntre(v.entrada_em, h) : 0;
    return {
      id: v.id,
      titulo: vehicleTitle(v),
      foto: parse<any[]>(v.fotos, [])[0]?.url ?? null,
      preco,
      fipe: v.fipe ? num(v.fipe) : null,
      vs_fipe_pct: v.fipe && preco ? Math.round(((preco - num(v.fipe)) / num(v.fipe)) * 1000) / 10 : null,
      dias,
      custo: custos.total(storeId, v.id),
      status: v.status,
    };
  });
  const total = itens.length;
  const valor = itens.reduce((a, b) => a + b.preco, 0);
  const comFipe = itens.filter((i) => i.vs_fipe_pct != null);
  return {
    total,
    valor_estoque: valor,
    custo_investido: itens.reduce((a, b) => a + b.custo, 0),
    idade_media: total ? Math.round(itens.reduce((a, b) => a + b.dias, 0) / total) : 0,
    parados_60: itens.filter((i) => i.dias > 60).sort((a, b) => b.dias - a.dias),
    faixas: {
      ate_30: itens.filter((i) => i.dias <= 30).length,
      de_31_60: itens.filter((i) => i.dias > 30 && i.dias <= 60).length,
      de_61_90: itens.filter((i) => i.dias > 60 && i.dias <= 90).length,
      acima_90: itens.filter((i) => i.dias > 90).length,
    },
    fipe: {
      acima: comFipe.filter((i) => i.vs_fipe_pct! > 3).length,
      na_media: comFipe.filter((i) => Math.abs(i.vs_fipe_pct!) <= 3).length,
      abaixo: comFipe.filter((i) => i.vs_fipe_pct! < -3).length,
      sem_fipe: total - comFipe.length,
      media_pct: comFipe.length ? Math.round((comFipe.reduce((a, b) => a + b.vs_fipe_pct!, 0) / comFipe.length) * 10) / 10 : null,
    },
    itens: itens.sort((a, b) => b.dias - a.dias),
  };
}

// ───────── vendas ─────────

export interface ClienteVenda {
  nome: string;
  tipo_pessoa: "fisica" | "juridica";
  doc?: string;
  rg?: string | null;
  nascimento?: string | null;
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

export interface Troca {
  marca: string;
  modelo: string;
  ano?: number | null;
  placa?: string | null;
  km?: number | null;
  valor: number;
  entrar_no_estoque?: boolean;
}

export const FORMAS = {
  a_vista: "À vista",
  financiamento: "Financiamento",
  troca_mais_dinheiro: "Troca + dinheiro",
  troca_mais_financiamento: "Troca + financiamento",
  consorcio: "Consórcio",
  cartao: "Cartão",
} as const;

function mapVenda(r: any) {
  if (!r) return null;
  const cliente = parse<ClienteVenda>(r.cliente, { nome: "", tipo_pessoa: "fisica" });
  return {
    ...r,
    cliente: { ...cliente, doc: decrypt(r.cliente_doc_enc) ?? "" },
    troca: parse<Troca | null>(r.troca, null),
  } as Venda;
}
export interface Venda {
  id: number;
  store_id: number;
  vehicle_id: string;
  contact_id: number | null;
  vendedor_id: number | null;
  data: string;
  valor_venda: number;
  forma_pagamento: keyof typeof FORMAS;
  entrada: number | null;
  valor_financiado: number | null;
  banco: string | null;
  troca: Troca | null;
  comissao: number | null;
  cliente: ClienteVenda;
  observacoes: string | null;
  status: "ativa" | "cancelada";
  created_at: string;
}

export const vendas = {
  list(storeId: number, f: { de?: string; ate?: string; vendedorId?: number } = {}) {
    const w = ["v.store_id = ?"];
    const a: unknown[] = [storeId];
    if (f.de) (w.push("v.data >= ?"), a.push(f.de));
    if (f.ate) (w.push("v.data <= ?"), a.push(f.ate));
    if (f.vendedorId) (w.push("v.vendedor_id = ?"), a.push(f.vendedorId));
    const rows = db
      .prepare(
        `SELECT v.*, u.nome AS vendedor, ve.marca, ve.modelo, ve.versao, ve.ano_fab, ve.ano_modelo, ve.placa,
          (SELECT status FROM notas_fiscais n WHERE n.venda_id = v.id AND n.tipo = 'saida' ORDER BY id DESC LIMIT 1) AS nf_status,
          (SELECT id FROM notas_fiscais n WHERE n.venda_id = v.id AND n.tipo = 'saida' ORDER BY id DESC LIMIT 1) AS nf_id
         FROM vendas v LEFT JOIN users u ON u.id = v.vendedor_id LEFT JOIN vehicles ve ON ve.id = v.vehicle_id
         WHERE ${w.join(" AND ")} ORDER BY v.data DESC, v.id DESC`,
      )
      .all(...(a as any[])) as any[];
    return rows.map((r) => ({ ...mapVenda(r)!, vendedor: r.vendedor, veiculo: vehicleTitle(r), placa: r.placa, nf_status: r.nf_status, nf_id: r.nf_id }));
  },
  get(id: number, storeId: number): Venda | null {
    return mapVenda(db.prepare("SELECT * FROM vendas WHERE id = ? AND store_id = ?").get(id, storeId));
  },
  create(
    storeId: number,
    v: Omit<Venda, "id" | "store_id" | "created_at" | "status"> & { lancar_receita?: boolean; receita_paga?: boolean },
    userId: number | null,
  ): Venda {
    const ve = vehicles.get(v.vehicle_id, storeId);
    if (!ve) throw new Error("Veículo não encontrado.");
    if (ve.status === "vendido") throw new Error("Esse veículo já está marcado como vendido.");
    const { doc, ...cliente } = v.cliente;
    const r = db
      .prepare(
        `INSERT INTO vendas (store_id, vehicle_id, contact_id, vendedor_id, data, valor_venda, forma_pagamento, entrada, valor_financiado, banco, troca, comissao, cliente, cliente_doc_enc, observacoes)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        storeId,
        v.vehicle_id,
        v.contact_id ?? null,
        v.vendedor_id ?? null,
        v.data,
        v.valor_venda,
        v.forma_pagamento,
        v.entrada ?? null,
        v.valor_financiado ?? null,
        v.banco ?? null,
        v.troca ? JSON.stringify(v.troca) : null,
        v.comissao ?? null,
        JSON.stringify(cliente),
        doc ? encrypt(doc.replace(/\D/g, "")) : null,
        v.observacoes ?? null,
      );
    const id = Number(r.lastInsertRowid);
    db.prepare("UPDATE vehicles SET status = 'vendido', vendido_em = ?, updated_at = ? WHERE id = ? AND store_id = ?").run(v.data, new Date().toISOString(), v.vehicle_id, storeId);
    const titulo = vehicleTitle(ve);

    // financeiro: receita da venda (menos a troca, que entra como veículo) e comissão do vendedor
    if (v.lancar_receita !== false) {
      const emDinheiro = v.valor_venda - (v.troca?.valor ?? 0);
      if (emDinheiro > 0)
        lancamentos.create(storeId, {
          tipo: "receita",
          categoria: "venda_veiculo",
          descricao: `Venda: ${titulo} · ${v.cliente.nome}`,
          valor: emDinheiro,
          vencimento: v.data,
          pago_em: v.receita_paga ? v.data : null,
          vehicle_id: v.vehicle_id,
          venda_id: id,
        });
    }
    if (v.comissao) custos.add(storeId, v.vehicle_id, { tipo: "comissao", descricao: "Comissão do vendedor", valor: v.comissao, data: v.data, lancar: true });

    // a troca entra no estoque como veículo novo, com o valor pago como custo de compra
    if (v.troca?.entrar_no_estoque) {
      const tid = `TR${id}${Date.now().toString(36).slice(-4).toUpperCase()}`;
      vehicles.upsert({ id: tid, store_id: storeId, marca: v.troca.marca, modelo: v.troca.modelo, ano_fab: v.troca.ano ?? null, ano_modelo: v.troca.ano ?? null, km: v.troca.km ?? null, status: "reservado" } as any);
      db.prepare("UPDATE vehicles SET placa = ?, entrada_em = ? WHERE id = ?").run(v.troca.placa ?? null, v.data, tid);
      custos.add(storeId, tid, { tipo: "compra", descricao: `Recebido na troca (venda ${id})`, valor: v.troca.valor, data: v.data, lancar: false });
    }

    if (v.contact_id) {
      const c = contacts.get(v.contact_id);
      if (c?.store_id === storeId) {
        leads.update(c.id, { stage: "vendido" } as any);
        events.add(storeId, c.id, "venda", { venda_id: id, valor: v.valor_venda, vehicle_id: v.vehicle_id }, userId);
        publish({ type: "lead", contactId: c.id });
      }
    }
    publish({ type: "loja", storeId, area: "vendas" });
    return vendas.get(id, storeId)!;
  },
  cancelar(id: number, storeId: number) {
    const v = vendas.get(id, storeId);
    if (!v || v.status === "cancelada") return v;
    db.prepare("UPDATE vendas SET status = 'cancelada' WHERE id = ?").run(id);
    db.prepare("UPDATE vehicles SET status = 'disponivel', vendido_em = NULL, updated_at = ? WHERE id = ? AND store_id = ?").run(new Date().toISOString(), v.vehicle_id, storeId);
    db.prepare("DELETE FROM lancamentos WHERE venda_id = ? AND store_id = ? AND pago_em IS NULL").run(id, storeId);
    publish({ type: "loja", storeId, area: "vendas" });
    return vendas.get(id, storeId);
  },
  resumoMes(storeId: number, mes = today().slice(0, 7)) {
    const r = db
      .prepare("SELECT COUNT(*) n, SUM(valor_venda) total FROM vendas WHERE store_id = ? AND status='ativa' AND substr(data,1,7) = ?")
      .get(storeId, mes) as any;
    const porVendedor = db
      .prepare(
        "SELECT u.nome, COUNT(*) n, SUM(v.valor_venda) total, SUM(COALESCE(v.comissao,0)) comissao FROM vendas v LEFT JOIN users u ON u.id = v.vendedor_id WHERE v.store_id = ? AND v.status='ativa' AND substr(v.data,1,7) = ? GROUP BY v.vendedor_id ORDER BY n DESC",
      )
      .all(storeId, mes) as any[];
    return { mes, vendas: num(r.n), faturamento: num(r.total), ticket_medio: r.n ? num(r.total) / num(r.n) : 0, por_vendedor: porVendedor };
  },
};

// ───────── DRE ─────────

/** Demonstrativo do mês: venda dos veículos, custo deles, comissões e despesas da loja. */
export function dre(storeId: number, mes: string) {
  const vs = db.prepare("SELECT * FROM vendas WHERE store_id = ? AND status='ativa' AND substr(data,1,7) = ?").all(storeId, mes) as any[];
  const receita_vendas = vs.reduce((a, v) => a + num(v.valor_venda), 0);
  let cmv = 0;
  let comissoes = 0;
  for (const v of vs) {
    const k = db.prepare("SELECT tipo, SUM(valor) v FROM veiculo_custos WHERE store_id = ? AND vehicle_id = ? GROUP BY tipo").all(storeId, v.vehicle_id) as any[];
    for (const c of k) {
      if (c.tipo === "comissao") comissoes += num(c.v);
      else cmv += num(c.v);
    }
  }
  // demais receitas e despesas do mês que não são de veículo (competência pelo vencimento)
  const outras = db
    .prepare(
      `SELECT tipo, categoria, SUM(valor) v FROM lancamentos WHERE store_id = ? AND substr(vencimento,1,7) = ?
        AND categoria NOT IN ('venda_veiculo','compra_veiculo','preparacao','despachante','comissao') GROUP BY tipo, categoria`,
    )
    .all(storeId, mes) as any[];
  const outrasReceitas = outras.filter((o) => o.tipo === "receita").map((o) => ({ categoria: o.categoria, label: catLabel(o.categoria), valor: num(o.v) }));
  const despesas = outras.filter((o) => o.tipo === "despesa").map((o) => ({ categoria: o.categoria, label: catLabel(o.categoria), valor: num(o.v) }));
  const receita_bruta = receita_vendas + outrasReceitas.reduce((a, b) => a + b.valor, 0);
  const lucro_bruto = receita_bruta - cmv;
  const total_despesas = despesas.reduce((a, b) => a + b.valor, 0);
  const resultado = lucro_bruto - comissoes - total_despesas;
  return {
    mes,
    veiculos_vendidos: vs.length,
    receita_vendas,
    outras_receitas: outrasReceitas,
    receita_bruta,
    custo_veiculos: cmv,
    lucro_bruto,
    comissoes,
    despesas,
    total_despesas,
    resultado,
    margem_pct: receita_bruta ? Math.round((resultado / receita_bruta) * 1000) / 10 : null,
  };
}

// ───────── conciliação bancária (.ofx) ─────────

export interface OfxTransacao {
  fitid: string;
  data: string;
  valor: number;
  descricao: string;
}

export function parseOfx(text: string): OfxTransacao[] {
  const out: OfxTransacao[] = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  const tag = (b: string, t: string) => {
    const m = b.match(new RegExp(`<${t}>([^<\\r\\n]*)`, "i"));
    return m ? m[1].trim() : "";
  };
  for (const b of blocks) {
    const dt = tag(b, "DTPOSTED");
    const valor = Number(tag(b, "TRNAMT").replace(",", "."));
    if (!dt || Number.isNaN(valor)) continue;
    out.push({
      fitid: tag(b, "FITID") || `${dt}-${valor}`,
      data: `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`,
      valor,
      descricao: tag(b, "MEMO") || tag(b, "NAME") || "Transação",
    });
  }
  return out;
}

/** Cruza o extrato com os lançamentos em aberto: mesmo valor, até 5 dias de diferença. */
export function conciliar(storeId: number, trs: OfxTransacao[]) {
  const usados = new Set<number>();
  return trs.map((t) => {
    const ja = db.prepare("SELECT id FROM lancamentos WHERE store_id = ? AND fitid = ?").get(storeId, t.fitid) as any;
    if (ja) return { ...t, situacao: "conciliado" as const, lancamento_id: ja.id };
    const tipo = t.valor >= 0 ? "receita" : "despesa";
    const cands = db
      .prepare(
        "SELECT * FROM lancamentos WHERE store_id = ? AND tipo = ? AND ABS(valor - ?) < 0.01 AND fitid IS NULL ORDER BY ABS(julianday(vencimento) - julianday(?)) LIMIT 5",
      )
      .all(storeId, tipo, Math.abs(t.valor), t.data) as unknown as Lancamento[];
    const c = cands.find((l) => !usados.has(l.id) && Math.abs(Date.parse(l.vencimento) - Date.parse(t.data)) <= 5 * 86_400_000);
    if (c) {
      usados.add(c.id);
      return { ...t, situacao: "sugerido" as const, lancamento_id: c.id, lancamento: c };
    }
    return { ...t, situacao: "sem_par" as const, lancamento_id: null };
  });
}
