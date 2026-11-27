import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth, requireRole, storeOf, userOf } from "./auth.js";
import { acoesSugeridas, FRENTE_IDS, FRENTES } from "../consultoria/diagnostico.js";
import { ACAO_STATUS, acoes, diagnosticos, ENCONTRO_TIPOS, encontros } from "../consultoria/repo.js";

const isDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const resposta = z.enum(["sim", "parcial", "nao"]);
const frente = z.enum(FRENTE_IDS as [string, ...string[]]);
const idParam = (req: any) => Number(req.params.id);
const bad = (reply: any, e: z.ZodError) => reply.code(400).send({ erro: e.issues[0]?.message ?? "Dados inválidos." });

const acaoSchema = z.object({
  frente,
  titulo: z.string().trim().min(3, "Escreva a ação.").max(240),
  detalhe: z.string().max(2000).nullish(),
  responsavel: z.string().max(120).nullish(),
  prazo: isDate.nullish(),
  prioridade: z.enum(["alta", "media", "baixa"]).default("media"),
  status: z.enum(ACAO_STATUS as [string, ...string[]]).default("a_fazer"),
});

const encontroSchema = z.object({
  data: z.string().min(10, "Informe a data."),
  tipo: z.enum(ENCONTRO_TIPOS),
  titulo: z.string().trim().min(3, "Dê um título ao encontro.").max(160),
  consultor: z.string().max(120).nullish(),
  participantes: z.string().max(400).nullish(),
  resumo: z.string().max(6000).nullish(),
  proximos_passos: z.string().max(4000).nullish(),
});

export function registerConsultoria(app: FastifyInstance) {
  app.register(async (r) => {
    r.addHook("preHandler", requireAuth);
    // consultoria é entre o consultor (administrador) e o dono da loja
    r.addHook("preHandler", requireRole("admin", "dono"));

    r.get("/api/consultoria", async (req) => {
      const storeId = storeOf(req);
      const lista = diagnosticos.list(storeId);
      const todas = acoes.list(storeId);
      const ens = encontros.list(storeId);
      const agora = new Date().toISOString();
      const futuros = ens.filter((e) => e.data >= agora.slice(0, 16)).sort((a, b) => a.data.localeCompare(b.data));
      return {
        frentes: FRENTES,
        diagnosticos: lista.map(({ respostas, observacoes, ...d }) => d),
        atual: lista[0] ?? null,
        acoes: todas,
        encontros: ens,
        resumo: {
          acoes: {
            total: todas.length,
            feitas: todas.filter((a) => a.status === "feito").length,
            fazendo: todas.filter((a) => a.status === "fazendo").length,
            atrasadas: todas.filter((a) => a.status !== "feito" && a.prazo && a.prazo < agora.slice(0, 10)).length,
          },
          proximo_encontro: futuros[0] ?? null,
          ultimo_encontro: ens.find((e) => e.data < agora.slice(0, 16)) ?? null,
        },
      };
    });

    r.get("/api/consultoria/diagnosticos/:id", async (req, reply) => diagnosticos.get(storeOf(req), idParam(req)) ?? reply.code(404).send({ erro: "Diagnóstico não encontrado." }));

    r.post("/api/consultoria/diagnosticos", async (req, reply) => {
      const p = z.object({ titulo: z.string().trim().min(3, "Dê um nome ao diagnóstico.").max(120), copiar_ultimo: z.boolean().default(false) }).safeParse(req.body ?? {});
      if (!p.success) return bad(reply, p.error);
      const storeId = storeOf(req);
      const base = p.data.copiar_ultimo ? (diagnosticos.list(storeId)[0] ?? null) : null;
      return diagnosticos.create(storeId, p.data.titulo, userOf(req).nome, base);
    });

    r.put("/api/consultoria/diagnosticos/:id", async (req, reply) => {
      const p = z
        .object({
          titulo: z.string().trim().min(3).max(120).optional(),
          respostas: z.record(z.string(), resposta).optional(),
          observacoes: z.record(z.string(), z.string().max(3000)).optional(),
          resumo: z.string().max(6000).nullish(),
        })
        .safeParse(req.body ?? {});
      if (!p.success) return bad(reply, p.error);
      const valid = new Set(FRENTES.flatMap((f) => f.perguntas.map((q) => q.id)));
      const respostas = p.data.respostas ? Object.fromEntries(Object.entries(p.data.respostas).filter(([k]) => valid.has(k))) : undefined;
      const observacoes = p.data.observacoes ? Object.fromEntries(Object.entries(p.data.observacoes).filter(([k]) => (FRENTE_IDS as string[]).includes(k))) : undefined;
      const d = diagnosticos.save(storeOf(req), idParam(req), { ...p.data, respostas: respostas as any, observacoes });
      return d ?? reply.code(404).send({ erro: "Diagnóstico não encontrado." });
    });

    r.delete("/api/consultoria/diagnosticos/:id", { preHandler: requireRole("admin") }, async (req) => {
      diagnosticos.remove(storeOf(req), idParam(req));
      return { ok: true };
    });

    // transforma as respostas "não" e "em parte" em ações do plano (sem duplicar as que já estão abertas)
    r.post("/api/consultoria/diagnosticos/:id/gerar-acoes", async (req, reply) => {
      const storeId = storeOf(req);
      const d = diagnosticos.get(storeId, idParam(req));
      if (!d) return reply.code(404).send({ erro: "Diagnóstico não encontrado." });
      const abertas = acoes.existingQuestions(storeId);
      const novas = acoesSugeridas(d.respostas).filter((s) => !abertas.has(s.pergunta_id));
      for (const s of novas) acoes.create(storeId, { ...s, diagnostico_id: d.id });
      return { criadas: novas.length };
    });

    r.post("/api/consultoria/acoes", async (req, reply) => {
      const p = acaoSchema.safeParse(req.body ?? {});
      if (!p.success) return bad(reply, p.error);
      return acoes.create(storeOf(req), p.data as any);
    });
    r.patch("/api/consultoria/acoes/:id", async (req, reply) => {
      const p = acaoSchema.partial().safeParse(req.body ?? {});
      if (!p.success) return bad(reply, p.error);
      return acoes.update(storeOf(req), idParam(req), p.data as any) ?? reply.code(404).send({ erro: "Ação não encontrada." });
    });
    r.delete("/api/consultoria/acoes/:id", async (req) => {
      acoes.remove(storeOf(req), idParam(req));
      return { ok: true };
    });

    r.post("/api/consultoria/encontros", async (req, reply) => {
      const p = encontroSchema.safeParse(req.body ?? {});
      if (!p.success) return bad(reply, p.error);
      const d = p.data;
      return encontros.create(storeOf(req), {
        data: d.data,
        tipo: d.tipo,
        titulo: d.titulo,
        consultor: d.consultor ?? null,
        participantes: d.participantes ?? null,
        resumo: d.resumo ?? null,
        proximos_passos: d.proximos_passos ?? null,
      });
    });
    r.patch("/api/consultoria/encontros/:id", async (req, reply) => {
      const p = encontroSchema.partial().safeParse(req.body ?? {});
      if (!p.success) return bad(reply, p.error);
      return encontros.update(storeOf(req), idParam(req), p.data as any) ?? reply.code(404).send({ erro: "Encontro não encontrado." });
    });
    r.delete("/api/consultoria/encontros/:id", async (req) => {
      encontros.remove(storeOf(req), idParam(req));
      return { ok: true };
    });
  });
}
