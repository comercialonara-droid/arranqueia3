import "./setup.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { stores, users } from "../src/db/repos.ts";
import { registerConsultoria } from "../src/api/consultoria.ts";
import { issueToken } from "../src/api/auth.ts";
import { calcularNotas, acoesSugeridas, FRENTES } from "../src/consultoria/diagnostico.ts";

const loja = stores.create("Loja Consultoria", "loja-consult");
const outra = stores.create("Outra Consultoria", "outra-consult");
const dono = users.create({ store_id: loja.id, role: "dono", nome: "Dono", email: "dono@consult", senha: "senha-forte-1" });
const vend = users.create({ store_id: loja.id, role: "vendedor", nome: "Vend", email: "vend@consult", senha: "senha-forte-1" });
const donoOutra = users.create({ store_id: outra.id, role: "dono", nome: "Dono 2", email: "dono2@consult", senha: "senha-forte-1" });

const app = Fastify();
registerConsultoria(app);
await app.ready();
const h = (u: { id: number }) => ({ cookie: `arranque_sessao=${encodeURIComponent(issueToken(u.id))}` });
const call = (u: { id: number }, method: string, url: string, payload?: unknown) => app.inject({ method: method as any, url, headers: h(u), payload: payload as any });

test("notas: sim vale 2, em parte 1, não 0; frente sem resposta fica sem nota", () => {
  const at = FRENTES.find((f) => f.id === "atendimento")!.perguntas.map((p) => p.id);
  const n = calcularNotas({ [at[0]]: "sim", [at[1]]: "parcial", [at[2]]: "nao" });
  assert.equal(n.frentes.atendimento, 50);
  assert.equal(n.frentes.vendas, null);
  assert.equal(n.geral, 50);
  assert.equal(n.respondidas, 3);
  assert.equal(n.total, 30);
  const s = acoesSugeridas({ [at[0]]: "sim", [at[1]]: "parcial", [at[2]]: "nao" });
  assert.deepEqual(s.map((x) => x.prioridade), ["alta", "media"]);
});

test("diagnóstico → plano de ação sem duplicar → encontros", async () => {
  const d = (await call(dono, "POST", "/api/consultoria/diagnosticos", { titulo: "Diagnóstico inicial" })).json();
  assert.ok(d.id);
  const r = (await call(dono, "PUT", `/api/consultoria/diagnosticos/${d.id}`, { respostas: { at_resposta: "nao", vd_meta: "parcial", op_giro: "sim", inventada: "nao" }, observacoes: { atendimento: "Sem resposta à noite", foo: "x" } })).json();
  assert.equal(r.respostas.inventada, undefined);
  assert.equal(r.observacoes.foo, undefined);
  assert.equal(r.notas.frentes.atendimento, 0);
  assert.equal(r.notas.frentes.operacao, 100);

  const g1 = (await call(dono, "POST", `/api/consultoria/diagnosticos/${d.id}/gerar-acoes`)).json();
  assert.equal(g1.criadas, 2);
  const g2 = (await call(dono, "POST", `/api/consultoria/diagnosticos/${d.id}/gerar-acoes`)).json();
  assert.equal(g2.criadas, 0, "não duplica ações abertas");

  const all = (await call(dono, "GET", "/api/consultoria")).json();
  assert.equal(all.acoes.length, 2);
  assert.equal(all.acoes[0].prioridade, "alta");
  const feita = (await call(dono, "PATCH", `/api/consultoria/acoes/${all.acoes[0].id}`, { status: "feito" })).json();
  assert.ok(feita.concluida_em);

  const e = await call(dono, "POST", "/api/consultoria/encontros", { data: "2030-01-10T10:00", tipo: "visita", titulo: "Visita de diagnóstico" });
  assert.equal(e.statusCode, 200);
  const res = (await call(dono, "GET", "/api/consultoria")).json();
  assert.equal(res.resumo.acoes.feitas, 1);
  assert.equal(res.resumo.proximo_encontro.titulo, "Visita de diagnóstico");
});

test("vendedor não acessa; outra loja não enxerga nada", async () => {
  assert.equal((await call(vend, "GET", "/api/consultoria")).statusCode, 403);
  const o = (await call(donoOutra, "GET", "/api/consultoria")).json();
  assert.equal(o.diagnosticos.length, 0);
  assert.equal(o.acoes.length, 0);
  const mine = (await call(dono, "GET", "/api/consultoria")).json();
  assert.equal((await call(donoOutra, "GET", `/api/consultoria/diagnosticos/${mine.atual.id}`)).statusCode, 404);
  assert.equal((await call(donoOutra, "PATCH", `/api/consultoria/acoes/${mine.acoes[0].id}`, { status: "feito" })).statusCode, 404);
});
