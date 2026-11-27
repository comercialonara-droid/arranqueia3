import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { storeDir } from "../util/storage.js";
import { z } from "zod";
import { db } from "./schema.js";
import { fiscalPublic, getConfig, normDomain, setConfig, setFiscalToken } from "./config.js";
import { avisarVendedor, fila } from "./fila.js";
import { CATEGORIAS, conciliar, custos, CUSTO_TIPOS, dre, fluxoDeCaixa, FORMAS, lancamentos, lucroPorVeiculo, painelEstoque, parseOfx, vendas } from "./financeiro.js";
import { cancelar, consultar, danfeDemo, emitir, notas, pendenciasFiscais, xmlDemo } from "./nfe.js";
import { avaliacoes, CHECKLIST, fipe, valorSugerido } from "./avaliacao.js";
import { contratoVenda, termoAvaliacao } from "./documentos.js";
import { requireAuth, requireRole, storeOf, userOf } from "../api/auth.js";
import { config } from "../config.js";
import { stores, users, vehicles, vehicleTitle } from "../db/repos.js";
import { getSettings } from "../db/settings.js";
import { publish } from "../util/bus.js";
import { leadDoSite, vehicleSlug } from "../site/routes.js";

const isDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const bad = (reply: FastifyReply, e: z.ZodError) => reply.code(400).send({ erro: e.issues[0]?.message ?? "Dados inválidos." });
const id = (req: FastifyRequest) => Number((req.params as any).id);
const manager = requireRole("admin", "dono");
const isManager = (req: FastifyRequest) => userOf(req).role !== "vendedor";
const htmlDoc = (reply: FastifyReply, body: string) => reply.type("text/html; charset=utf-8").header("Cache-Control", "no-store").send(body);

const clienteSchema = z.object({
  nome: z.string().trim().min(3, "Informe o nome do cliente.").max(120),
  tipo_pessoa: z.enum(["fisica", "juridica"]).default("fisica"),
  doc: z.string().max(20).optional().default(""),
  rg: z.string().max(30).nullish(),
  nascimento: z.string().max(10).nullish(),
  email: z.string().max(120).nullish(),
  telefone: z.string().max(30).nullish(),
  cep: z.string().max(10).nullish(),
  logradouro: z.string().max(120).nullish(),
  numero: z.string().max(20).nullish(),
  complemento: z.string().max(60).nullish(),
  bairro: z.string().max(80).nullish(),
  municipio: z.string().max(80).nullish(),
  uf: z.string().max(2).nullish(),
});

const vendaSchema = z.object({
  vehicle_id: z.string().min(1, "Escolha o veículo."),
  contact_id: z.number().int().nullish(),
  vendedor_id: z.number().int().nullish(),
  data: isDate,
  valor_venda: z.number().positive("Informe o valor da venda."),
  forma_pagamento: z.enum(Object.keys(FORMAS) as [keyof typeof FORMAS, ...(keyof typeof FORMAS)[]]),
  entrada: z.number().nonnegative().nullish(),
  valor_financiado: z.number().nonnegative().nullish(),
  banco: z.string().max(60).nullish(),
  troca: z
    .object({ marca: z.string().min(1), modelo: z.string().min(1), ano: z.number().int().nullish(), placa: z.string().max(10).nullish(), km: z.number().int().nullish(), valor: z.number().nonnegative(), entrar_no_estoque: z.boolean().optional() })
    .nullish(),
  comissao: z.number().nonnegative().nullish(),
  cliente: clienteSchema,
  observacoes: z.string().max(2000).nullish(),
  lancar_receita: z.boolean().optional(),
  receita_paga: z.boolean().optional(),
});

const lancSchema = z.object({
  tipo: z.enum(["receita", "despesa"]),
  categoria: z.string().refine((c) => lancamentos.CAT_IDS.includes(c), "Categoria inválida."),
  descricao: z.string().trim().min(2, "Descreva o lançamento.").max(200),
  valor: z.number().positive("Informe o valor."),
  vencimento: isDate,
  pago_em: isDate.nullish(),
  conta: z.string().max(60).nullish(),
});

const avaliacaoSchema = z.object({
  contact_id: z.number().int().nullish(),
  cliente_nome: z.string().max(120).nullish(),
  cliente_telefone: z.string().max(30).nullish(),
  placa: z.string().max(10).nullish(),
  marca: z.string().trim().min(1, "Informe a marca."),
  modelo: z.string().trim().min(1, "Informe o modelo."),
  versao: z.string().max(120).nullish(),
  ano_fab: z.number().int().nullish(),
  ano_modelo: z.number().int().nullish(),
  km: z.number().int().nonnegative().nullish(),
  cor: z.string().max(40).nullish(),
  combustivel: z.string().max(40).nullish(),
  checklist: z.record(z.string(), z.enum(["ok", "atencao", "ruim", "na"])).default({}),
  fotos: z.array(z.object({ url: z.string() })).max(40).default([]),
  fipe: z.number().nonnegative().nullish(),
  fipe_codigo: z.string().max(40).nullish(),
  media_anuncios: z.number().nonnegative().nullish(),
  custos: z.array(z.object({ descricao: z.string().max(120), valor: z.number().nonnegative() })).max(30).default([]),
  margem: z.number().nonnegative().nullish(),
  valor_ofertado: z.number().nonnegative().nullish(),
  status: z.enum(["rascunho", "ofertada", "aceita", "recusada", "comprada"]).optional(),
  observacoes: z.string().max(3000).nullish(),
});

const siteSchema = z.object({
  ativo: z.boolean(),
  dominio: z.string().max(120),
  cor_destaque: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use uma cor no formato #RRGGBB."),
  logo_url: z.string().max(400),
  hero_url: z.string().max(400),
  titulo: z.string().trim().min(3).max(80),
  subtitulo: z.string().max(220),
  chamada_topo: z.string().max(80),
  sobre: z.string().max(600),
  whatsapp: z.string().max(20),
  telefones: z.string().max(120),
  cnpj: z.string().max(20),
  condicoes: z.array(z.object({ titulo: z.string().max(40), texto: z.string().max(200) })).max(3),
  depoimentos: z.array(z.object({ autor: z.string().max(60), texto: z.string().max(400), handle: z.string().max(40).optional() })).max(9),
  mostrar_precos: z.boolean(),
  meta_pixel_id: z.string().max(30),
});

const fiscalSchema = z.object({
  ambiente: z.enum(["homologacao", "producao"]),
  token: z.string().max(200).nullish(),
  remover_token: z.boolean().optional(),
  cnpj: z.string().max(20),
  inscricao_estadual: z.string().max(20),
  razao_social: z.string().max(120),
  nome_fantasia: z.string().max(120),
  regime_tributario: z.enum(["1", "2", "3"]),
  logradouro: z.string().max(120),
  numero: z.string().max(20),
  bairro: z.string().max(80),
  municipio: z.string().max(80),
  uf: z.string().length(2),
  cep: z.string().max(10),
  serie: z.string().max(3),
  ncm_padrao: z.string().max(10),
  cfop_venda: z.string().max(4),
  cfop_entrada: z.string().max(4),
  natureza_venda: z.string().max(60),
  natureza_entrada: z.string().max(60),
  cst_icms: z.string().max(4),
  info_complementar: z.string().max(1000),
});

export function registerLoja(app: FastifyInstance) {
  app.register(async (r) => {
    r.addHook("preHandler", requireAuth);

    // ───────── fila de vendedores ─────────
    r.get("/api/fila", async (req) => {
      const storeId = storeOf(req);
      const me = userOf(req);
      return {
        config: getConfig(storeId, "fila"),
        quadro: fila.quadro(storeId),
        pendentes: fila.pendentes(storeId, isManager(req) ? undefined : me.id),
        historico: isManager(req) ? fila.historico(storeId) : fila.historico(storeId).filter((h: any) => h.user_id === me.id),
        resumo: fila.resumo(storeId),
        eu: me.id,
      };
    });
    r.post("/api/fila/status", async (req, reply) => {
      const b = z.object({ status: z.enum(["disponivel", "pausa", "fora"]), user_id: z.number().int().optional() }).safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      const storeId = storeOf(req);
      const alvo = b.data.user_id ?? userOf(req).id;
      if (alvo !== userOf(req).id && !isManager(req)) return reply.code(403).send({ erro: "Só o gerente muda o status de outro vendedor." });
      const u = users.get(alvo);
      if (!u || u.store_id !== storeId || !["vendedor", "dono"].includes(u.role)) return reply.code(404).send({ erro: "Vendedor não encontrado nesta loja." });
      fila.setStatus(storeId, alvo, b.data.status);
      return { ok: true };
    });
    r.post("/api/fila/ordem", { preHandler: manager }, async (req, reply) => {
      const b = z.object({ ordem: z.array(z.number().int()).min(1) }).safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      fila.reordenar(storeOf(req), b.data.ordem);
      return { ok: true };
    });
    r.put("/api/fila/config", { preHandler: manager }, async (req, reply) => {
      const b = z
        .object({ ativa: z.boolean(), prazo_aceite_min: z.number().int().min(1).max(120), repassar_automatico: z.boolean(), max_repasses: z.number().int().min(1).max(10), penalizar_quem_perde: z.boolean() })
        .safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      return setConfig(storeOf(req), "fila", b.data);
    });
    r.post("/api/fila/:id/assumir", async (req, reply) => {
      const a = fila.get(id(req));
      if (!a || a.store_id !== storeOf(req)) return reply.code(404).send({ erro: "Lead não encontrado na fila." });
      const me = userOf(req);
      if (a.status === "aceito") return a.user_id === me.id ? a : reply.code(409).send({ erro: "Outro vendedor já assumiu esse lead." });
      if (a.status !== "aguardando" && a.status !== "sem_vendedor") return reply.code(409).send({ erro: "Esse lead já saiu da fila." });
      if (a.status === "aguardando" && a.user_id !== me.id && !isManager(req)) return reply.code(403).send({ erro: "Esse lead está com outro vendedor da vez." });
      return fila.aceitar(a.id, me.role === "admin" && a.user_id ? a.user_id : me.id);
    });
    r.post("/api/fila/:id/repassar", async (req, reply) => {
      const a = fila.get(id(req));
      if (!a || a.store_id !== storeOf(req)) return reply.code(404).send({ erro: "Lead não encontrado na fila." });
      if (a.user_id !== userOf(req).id && !isManager(req)) return reply.code(403).send({ erro: "Você não pode repassar este lead." });
      const res = fila.repassar(a.id, isManager(req) ? "gerente" : "vendedor");
      if (!res) return reply.code(409).send({ erro: "Esse lead não está mais aguardando." });
      if (res.vendedor && res.nova) await avisarVendedor(res.atribuicao, res.vendedor);
      return { ok: true, vendedor: res.vendedor?.nome ?? null };
    });
    r.post("/api/fila/:id/atribuir", { preHandler: manager }, async (req, reply) => {
      const a = fila.get(id(req));
      const b = z.object({ user_id: z.number().int() }).safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      if (!a || a.store_id !== storeOf(req)) return reply.code(404).send({ erro: "Lead não encontrado na fila." });
      const res = fila.atribuir(a.store_id, a.contact_id, "gerente", a.motivo, a.resumo, { userId: b.data.user_id });
      if (res.vendedor) await avisarVendedor(res.atribuicao, res.vendedor);
      return { ok: true };
    });

    // ───────── estoque: documentos, custos e painel ─────────
    r.get("/api/estoque/painel", { preHandler: manager }, async (req) => painelEstoque(storeOf(req)));
    r.get("/api/veiculos/:id/gestao", async (req, reply) => {
      const storeId = storeOf(req);
      const vid = (req.params as any).id as string;
      const v = db.prepare("SELECT id, placa, chassi, renavam, entrada_em, anunciar_portais, vendido_em FROM vehicles WHERE id = ? AND store_id = ?").get(vid, storeId) as any;
      if (!v) return reply.code(404).send({ erro: "Veículo não encontrado." });
      const site = getConfig(storeId, "site");
      const store = stores.get(storeId)!;
      const full = vehicles.get(vid, storeId)!;
      return {
        ...v,
        anunciar_portais: Boolean(v.anunciar_portais),
        custos: isManager(req) ? custos.list(storeId, vid) : [],
        custo_total: isManager(req) ? custos.total(storeId, vid) : null,
        tipos: CUSTO_TIPOS,
        url_site: `${site.dominio ? `https://${normDomain(site.dominio)}` : `${config.publicUrl}/loja/${store.slug}`}/veiculo/${vehicleSlug(full)}`,
      };
    });
    r.patch("/api/veiculos/:id/documentos", { preHandler: manager }, async (req, reply) => {
      const b = z
        .object({
          placa: z.string().max(10).nullish(),
          chassi: z.string().max(20).nullish(),
          renavam: z.string().max(15).nullish(),
          entrada_em: isDate.nullish(),
          anunciar_portais: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      const storeId = storeOf(req);
      const vid = (req.params as any).id as string;
      if (!vehicles.get(vid, storeId)) return reply.code(404).send({ erro: "Veículo não encontrado." });
      const d = b.data;
      const sets: string[] = [];
      const vals: unknown[] = [];
      for (const k of ["placa", "chassi", "renavam", "entrada_em"] as const)
        if (k in d) {
          sets.push(`${k} = ?`);
          const v = d[k];
          vals.push(typeof v === "string" ? (k === "placa" || k === "chassi" ? v.toUpperCase().replace(/\s/g, "") : v.trim()) || null : null);
        }
      if (d.anunciar_portais !== undefined) (sets.push("anunciar_portais = ?"), vals.push(d.anunciar_portais ? 1 : 0));
      if (d.placa) (sets.push("final_placa = ?"), vals.push(d.placa.replace(/\s/g, "").slice(-1)));
      if (sets.length) db.prepare(`UPDATE vehicles SET ${sets.join(", ")}, updated_at = ? WHERE id = ? AND store_id = ?`).run(...(vals as any[]), new Date().toISOString(), vid, storeId);
      return { ok: true };
    });
    r.post("/api/veiculos/:id/custos", { preHandler: manager }, async (req, reply) => {
      const b = z
        .object({
          tipo: z.enum(CUSTO_TIPOS.map((t) => t.id) as [string, ...string[]]),
          descricao: z.string().max(160).nullish(),
          valor: z.number().positive("Informe o valor."),
          data: isDate.optional(),
          lancar: z.boolean().default(true),
          pago: z.boolean().default(false),
        })
        .safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      try {
        const c = custos.add(storeOf(req), (req.params as any).id, b.data as any);
        publish({ type: "loja", storeId: storeOf(req), area: "financeiro" });
        return c;
      } catch (e) {
        return reply.code(404).send({ erro: (e as Error).message });
      }
    });
    r.delete("/api/custos/:id", { preHandler: manager }, async (req) => {
      custos.remove(storeOf(req), id(req));
      return { ok: true };
    });

    // ───────── vendas ─────────
    r.get("/api/vendas", async (req) => {
      const q = req.query as { de?: string; ate?: string };
      const storeId = storeOf(req);
      return {
        vendas: vendas.list(storeId, { de: q.de, ate: q.ate, vendedorId: isManager(req) ? undefined : userOf(req).id }),
        resumo: vendas.resumoMes(storeId),
        formas: FORMAS,
      };
    });
    r.get("/api/vendas/opcoes", async (req) => {
      const storeId = storeOf(req);
      return {
        veiculos: vehicles.available(storeId).map((v) => ({ id: v.id, titulo: vehicleTitle(v), preco: v.preco_promocional || v.preco, foto: v.fotos[0]?.url ?? null })),
        vendedores: users.sellers(storeId).filter((u) => u.ativo).map((u) => ({ id: u.id, nome: u.nome })),
        formas: FORMAS,
      };
    });
    r.get("/api/clientes", async (req) => {
      const q = String((req.query as any).q ?? "").trim();
      if (q.length < 2) return [];
      const like = `%${q}%`;
      return db
        .prepare(
          `SELECT c.id, COALESCE(c.nome, c.nome_perfil) AS nome, c.wa_id, s.nome_completo FROM contacts c
           LEFT JOIN simulations s ON s.id = (SELECT id FROM simulations WHERE contact_id = c.id ORDER BY id DESC LIMIT 1)
           WHERE c.store_id = ? AND c.channel != 'simulador' AND (c.nome LIKE ? OR c.nome_perfil LIKE ? OR c.wa_id LIKE ?) ORDER BY c.id DESC LIMIT 12`,
        )
        .all(storeOf(req), like, like, like);
    });
    r.post("/api/vendas", async (req, reply) => {
      const b = vendaSchema.safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      const me = userOf(req);
      const data = { ...b.data, vendedor_id: isManager(req) ? b.data.vendedor_id ?? null : me.id };
      try {
        return vendas.create(storeOf(req), data as any, me.id);
      } catch (e) {
        return reply.code(409).send({ erro: (e as Error).message });
      }
    });
    r.get("/api/vendas/:id", async (req, reply) => {
      const v = vendas.get(id(req), storeOf(req));
      if (!v || (!isManager(req) && v.vendedor_id !== userOf(req).id)) return reply.code(404).send({ erro: "Venda não encontrada." });
      return { ...v, veiculo: vehicleTitle(vehicles.get(v.vehicle_id) ?? ({ marca: "", modelo: "" } as any)) };
    });
    r.post("/api/vendas/:id/cancelar", { preHandler: manager }, async (req, reply) => {
      const v = vendas.cancelar(id(req), storeOf(req));
      return v ?? reply.code(404).send({ erro: "Venda não encontrada." });
    });
    r.get("/api/vendas/:id/contrato", async (req, reply) => {
      const v = vendas.get(id(req), storeOf(req));
      if (!v || (!isManager(req) && v.vendedor_id !== userOf(req).id)) return reply.code(404).send({ erro: "Venda não encontrada." });
      return htmlDoc(reply, contratoVenda(v));
    });

    // ───────── financeiro ─────────
    r.get("/api/financeiro", { preHandler: manager }, async (req) => {
      const storeId = storeOf(req);
      const q = req.query as { mes?: string };
      const mes = /^\d{4}-\d{2}$/.test(q.mes ?? "") ? q.mes! : new Date().toISOString().slice(0, 7);
      return { resumo: lancamentos.resumo(storeId), fluxo: fluxoDeCaixa(storeId), dre: dre(storeId, mes), categorias: CATEGORIAS };
    });
    r.get("/api/financeiro/lancamentos", { preHandler: manager }, async (req) => lancamentos.list(storeOf(req), req.query as any));
    r.post("/api/financeiro/lancamentos", { preHandler: manager }, async (req, reply) => {
      const b = lancSchema.safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      const l = lancamentos.create(storeOf(req), b.data as any);
      publish({ type: "loja", storeId: storeOf(req), area: "financeiro" });
      return l;
    });
    r.put("/api/financeiro/lancamentos/:id", { preHandler: manager }, async (req, reply) => {
      const b = lancSchema.partial().safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      const l = lancamentos.update(id(req), storeOf(req), b.data as any);
      publish({ type: "loja", storeId: storeOf(req), area: "financeiro" });
      return l ?? reply.code(404).send({ erro: "Lançamento não encontrado." });
    });
    r.delete("/api/financeiro/lancamentos/:id", { preHandler: manager }, async (req) => {
      lancamentos.remove(id(req), storeOf(req));
      publish({ type: "loja", storeId: storeOf(req), area: "financeiro" });
      return { ok: true };
    });
    r.get("/api/financeiro/lucro", { preHandler: manager }, async (req) => lucroPorVeiculo(storeOf(req)));
    r.post("/api/financeiro/ofx", { preHandler: manager }, async (req, reply) => {
      const f = (req as any).isMultipart?.() ? await (req as any).file() : null;
      const text = f ? (await f.toBuffer()).toString("latin1") : String((req.body as any)?.texto ?? "");
      const trs = parseOfx(text);
      if (!trs.length) return reply.code(400).send({ erro: "Não encontrei transações nesse arquivo. Exporte o extrato em formato OFX no site do banco." });
      return { transacoes: conciliar(storeOf(req), trs) };
    });
    r.post("/api/financeiro/conciliar", { preHandler: manager }, async (req, reply) => {
      const b = z
        .object({
          itens: z.array(
            z.object({
              fitid: z.string(),
              data: isDate,
              valor: z.number(),
              descricao: z.string(),
              lancamento_id: z.number().int().nullish(),
              criar: z.object({ categoria: z.string() }).nullish(),
            }),
          ),
        })
        .safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      const storeId = storeOf(req);
      let n = 0;
      for (const it of b.data.itens) {
        if (it.lancamento_id) {
          lancamentos.update(it.lancamento_id, storeId, { pago_em: it.data, fitid: it.fitid });
          n++;
        } else if (it.criar) {
          lancamentos.create(storeId, { tipo: it.valor >= 0 ? "receita" : "despesa", categoria: it.criar.categoria, descricao: it.descricao, valor: Math.abs(it.valor), vencimento: it.data, pago_em: it.data, fitid: it.fitid });
          n++;
        }
      }
      publish({ type: "loja", storeId, area: "financeiro" });
      return { conciliados: n };
    });

    // ───────── notas fiscais ─────────
    r.get("/api/notas", { preHandler: manager }, async (req) => {
      const storeId = storeOf(req);
      const cfg = getConfig(storeId, "fiscal");
      return {
        notas: notas.list(storeId).map(({ payload, retorno, ...n }) => n),
        fiscal: fiscalPublic(storeId),
        pendencias: pendenciasFiscais(cfg),
        demo: !fiscalPublic(storeId).token_configurado,
      };
    });
    r.put("/api/notas/config", { preHandler: manager }, async (req, reply) => {
      const b = fiscalSchema.safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      const storeId = storeOf(req);
      const { token, remover_token, ...rest } = b.data;
      setConfig(storeId, "fiscal", rest as any);
      if (remover_token) setFiscalToken(storeId, null);
      else if (token?.trim()) setFiscalToken(storeId, token.trim());
      return fiscalPublic(storeId);
    });
    r.post("/api/notas/emitir", { preHandler: manager }, async (req, reply) => {
      const b = z
        .object({
          tipo: z.enum(["saida", "entrada"]),
          venda_id: z.number().int().nullish(),
          avaliacao_id: z.number().int().nullish(),
          vehicle_id: z.string().nullish(),
          valor: z.number().positive().nullish(),
          cliente: clienteSchema.nullish(),
        })
        .safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      const storeId = storeOf(req);
      const d = b.data;
      let inp: Parameters<typeof emitir>[0];
      if (d.tipo === "saida") {
        const v = d.venda_id ? vendas.get(d.venda_id, storeId) : null;
        if (!v) return reply.code(400).send({ erro: "Escolha a venda para emitir a nota de saída." });
        if (v.status !== "ativa") return reply.code(409).send({ erro: "Essa venda foi cancelada." });
        inp = { storeId, tipo: "saida", vehicleId: v.vehicle_id, cliente: d.cliente ?? v.cliente, valor: d.valor ?? v.valor_venda, vendaId: v.id, forma: v.forma_pagamento };
      } else {
        const a = d.avaliacao_id ? avaliacoes.get(d.avaliacao_id, storeId) : null;
        const vehicleId = d.vehicle_id ?? a?.vehicle_id;
        if (!vehicleId) return reply.code(400).send({ erro: "Escolha o veículo comprado (ou compre a avaliação antes)." });
        if (!d.cliente) return reply.code(400).send({ erro: "Informe os dados de quem vendeu o veículo para a loja." });
        const compra = (db.prepare("SELECT SUM(valor) v FROM veiculo_custos WHERE store_id = ? AND vehicle_id = ? AND tipo = 'compra'").get(storeId, vehicleId) as any).v;
        const valor = d.valor ?? a?.valor_ofertado ?? compra;
        if (!valor) return reply.code(400).send({ erro: "Informe o valor pago pelo veículo." });
        inp = { storeId, tipo: "entrada", vehicleId, cliente: d.cliente, valor, avaliacaoId: a?.id ?? null };
      }
      const res = await emitir(inp);
      if (res.pendencias) return reply.code(422).send({ erro: `Falta preencher: ${res.pendencias.join(", ")}.`, pendencias: res.pendencias });
      if (res.erro) return reply.code(409).send({ erro: res.erro });
      const { payload, retorno, ...n } = res.nota!;
      return n;
    });
    r.post("/api/notas/:id/consultar", { preHandler: manager }, async (req, reply) => {
      const n = await consultar(id(req), storeOf(req));
      if (!n) return reply.code(404).send({ erro: "Nota não encontrada." });
      const { payload, retorno, ...rest } = n;
      return rest;
    });
    r.post("/api/notas/:id/cancelar", { preHandler: manager }, async (req, reply) => {
      const res = await cancelar(id(req), storeOf(req), String((req.body as any)?.justificativa ?? ""));
      if (res.erro) return reply.code(409).send({ erro: res.erro });
      return { ok: true };
    });
    r.get("/api/notas/:id/danfe", { preHandler: manager }, async (req, reply) => {
      const n = notas.get(id(req), storeOf(req));
      if (!n) return reply.code(404).send({ erro: "Nota não encontrada." });
      if (!n.demo && n.danfe_url) return reply.redirect(n.danfe_url);
      return htmlDoc(reply, danfeDemo(n));
    });
    r.get("/api/notas/:id/xml", { preHandler: manager }, async (req, reply) => {
      const n = notas.get(id(req), storeOf(req));
      if (!n) return reply.code(404).send({ erro: "Nota não encontrada." });
      if (!n.demo && n.xml_url) return reply.redirect(n.xml_url);
      return reply.type("application/xml").header("Content-Disposition", `attachment; filename="nfe-${n.numero ?? n.id}-demonstracao.xml"`).send(xmlDemo(n));
    });

    // ───────── avaliações ─────────
    r.get("/api/avaliacoes", async (req) => ({ avaliacoes: avaliacoes.list(storeOf(req)), checklist: CHECKLIST }));
    r.get("/api/avaliacoes/:id", async (req, reply) => avaliacoes.get(id(req), storeOf(req)) ?? reply.code(404).send({ erro: "Avaliação não encontrada." }));
    r.post("/api/avaliacoes", async (req, reply) => {
      const b = avaliacaoSchema.safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      return avaliacoes.save(storeOf(req), b.data as any, undefined, userOf(req).id);
    });
    r.put("/api/avaliacoes/:id", async (req, reply) => {
      const b = avaliacaoSchema.safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      try {
        return avaliacoes.save(storeOf(req), b.data as any, id(req));
      } catch (e) {
        return reply.code(404).send({ erro: (e as Error).message });
      }
    });
    // fotos da vistoria: qualquer pessoa do time pode enviar (o celular do vendedor no pátio)
    r.post("/api/avaliacoes/fotos", async (req, reply) => {
      const file = (req as any).isMultipart?.() ? await (req as any).file() : null;
      if (!file) return reply.code(400).send({ erro: "Nenhuma foto enviada." });
      const ext = (path.extname(file.filename || "").toLowerCase() || ".jpg").replace(/[^.a-z0-9]/g, "");
      if (![".jpg", ".jpeg", ".png", ".webp", ".heic"].includes(ext)) return reply.code(400).send({ erro: "Use foto JPG, PNG ou WEBP." });
      const buf = await file.toBuffer();
      const name = `aval-${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`;
      const dir = storeDir("uploads", storeOf(req));
      await fs.promises.writeFile(path.join(config.dataDir, "uploads", dir, name), buf);
      return { url: `/uploads/${dir}/${name}` };
    });
    r.post("/api/avaliacoes/calcular", async (req) => ({ valor_sugerido: valorSugerido(req.body as any) }));
    r.post("/api/avaliacoes/:id/assinatura", async (req, reply) => {
      const sig = String((req.body as any)?.assinatura ?? "");
      if (!sig.startsWith("data:image/png;base64,") || sig.length > 400_000) return reply.code(400).send({ erro: "Assinatura inválida." });
      return avaliacoes.assinar(id(req), storeOf(req), sig) ?? reply.code(404).send({ erro: "Avaliação não encontrada." });
    });
    r.post("/api/avaliacoes/:id/comprar", { preHandler: manager }, async (req, reply) => {
      const b = z.object({ valor: z.number().positive("Informe o valor pago."), lancar: z.boolean().default(true) }).safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      try {
        return avaliacoes.comprar(id(req), storeOf(req), b.data.valor, b.data.lancar);
      } catch (e) {
        return reply.code(404).send({ erro: (e as Error).message });
      }
    });
    r.delete("/api/avaliacoes/:id", { preHandler: manager }, async (req) => {
      avaliacoes.remove(id(req), storeOf(req));
      return { ok: true };
    });
    r.get("/api/avaliacoes/:id/termo", async (req, reply) => {
      const a = avaliacoes.get(id(req), storeOf(req));
      if (!a) return reply.code(404).send({ erro: "Avaliação não encontrada." });
      const labels = Object.fromEntries(CHECKLIST.map((c) => [c.id, c.label]));
      const chk = Object.fromEntries(Object.entries(a.checklist).map(([k, v]) => [labels[k] ?? k, v]));
      return htmlDoc(reply, termoAvaliacao({ ...a, checklist: chk }, getSettings(storeOf(req)).loja.nome));
    });
    r.get("/api/fipe/*", async (req, reply) => {
      const p = `/${(req.params as any)["*"]}`;
      if (!/^\/(carros|motos|caminhoes)\/marcas(\/\d+\/modelos(\/\d+\/anos(\/[\w-]+)?)?)?$/.test(p)) return reply.code(400).send({ erro: "Consulta FIPE inválida." });
      try {
        return await fipe(p);
      } catch (e) {
        return reply.code(502).send({ erro: `A tabela FIPE não respondeu agora (${(e as Error).message}). Digite o valor à mão.` });
      }
    });

    // ───────── site da loja e portais ─────────
    r.get("/api/site", { preHandler: manager }, async (req) => {
      const storeId = storeOf(req);
      const store = stores.get(storeId)!;
      const site = getConfig(storeId, "site");
      const total = (db.prepare("SELECT COUNT(*) n FROM vehicles WHERE store_id = ? AND status != 'vendido' AND COALESCE(preco_promocional, preco, 0) > 0").get(storeId) as any).n;
      const leadsSite = (db.prepare("SELECT COUNT(*) n FROM events WHERE store_id = ? AND name = 'lead_site' AND created_at > ?").get(storeId, new Date(Date.now() - 30 * 86_400_000).toISOString()) as any).n;
      return {
        site,
        endereco: `${config.publicUrl}/loja/${store.slug}`,
        dominio_url: site.dominio ? `https://${normDomain(site.dominio)}` : null,
        no_site: total,
        leads_30d: leadsSite,
        dns: { tipo: "CNAME", nome: "www", valor: new URL(config.publicUrl).host },
      };
    });
    r.put("/api/site", { preHandler: manager }, async (req, reply) => {
      const b = siteSchema.safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      const storeId = storeOf(req);
      const dominio = normDomain(b.data.dominio);
      if (dominio) {
        const outro = db.prepare("SELECT store_id FROM loja_config WHERE chave = 'site' AND store_id != ? AND json_extract(valor, '$.dominio') = ?").get(storeId, dominio) as any;
        if (outro) return reply.code(409).send({ erro: "Esse domínio já está ligado a outra loja." });
      }
      return setConfig(storeId, "site", { ...b.data, dominio });
    });
    r.post("/api/site/lead-teste", { preHandler: manager }, async (req, reply) => {
      const b = z.object({ nome: z.string().min(2), telefone: z.string().min(8), mensagem: z.string().max(600).optional(), veiculo: z.string().optional() }).safeParse(req.body);
      if (!b.success) return bad(reply, b.error);
      try {
        return await leadDoSite(storeOf(req), b.data);
      } catch (e) {
        return reply.code(400).send({ erro: (e as Error).message });
      }
    });
    r.get("/api/portais", { preHandler: manager }, async (req) => {
      const storeId = storeOf(req);
      const store = stores.get(storeId)!;
      const rows = db.prepare("SELECT id, marca, modelo, versao, ano_fab, ano_modelo, preco, preco_promocional, status, anunciar_portais, fotos FROM vehicles WHERE store_id = ? AND status != 'vendido' ORDER BY updated_at DESC").all(storeId) as any[];
      return {
        feeds: {
          xml: `${config.publicUrl}/feed/${store.slug}/estoque.xml`,
          meta: `${config.publicUrl}/feed/${store.slug}/meta.csv`,
        },
        veiculos: rows.map((v) => ({
          id: v.id,
          titulo: vehicleTitle(v),
          preco: v.preco_promocional || v.preco,
          status: v.status,
          anunciar: Boolean(v.anunciar_portais),
          fotos: (JSON.parse(v.fotos || "[]") as any[]).length,
        })),
      };
    });
  });
}
