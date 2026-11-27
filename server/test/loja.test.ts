import "./setup.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import multipart from "@fastify/multipart";
import { contacts, stores, users, vehicles } from "../src/db/repos.ts";
import { saveSettings } from "../src/db/settings.ts";
import { issueToken } from "../src/api/auth.ts";
import { registerLoja } from "../src/loja/api.ts";
import { registerSite, rewriteForDomain } from "../src/site/routes.ts";
import { fila, filaTick } from "../src/loja/fila.ts";
import { setConfig } from "../src/loja/config.ts";
import { db } from "../src/loja/schema.ts";
import { parseOfx } from "../src/loja/financeiro.ts";
import { valorSugerido } from "../src/loja/avaliacao.ts";
import { handoff } from "../src/services/handoff.ts";

const loja = stores.create("Loja Gestão", "loja-gestao");
const outra = stores.create("Outra Gestão", "outra-gestao");
saveSettings(loja.id, { loja: { nome: "Loja Gestão", cidade: "Rio de Janeiro - RJ", endereco: "Av. Teste, 100" } });
const dono = users.create({ store_id: loja.id, role: "dono", nome: "Dono", email: "dono@gestao", senha: "senha-forte-1" });
const ana = users.create({ store_id: loja.id, role: "vendedor", nome: "Ana", email: "ana@gestao", senha: "senha-forte-1", recebe_leads: true });
const beto = users.create({ store_id: loja.id, role: "vendedor", nome: "Beto", email: "beto@gestao", senha: "senha-forte-1", recebe_leads: true });
const caio = users.create({ store_id: loja.id, role: "vendedor", nome: "Caio", email: "caio@gestao", senha: "senha-forte-1", recebe_leads: true });
const donoOutra = users.create({ store_id: outra.id, role: "dono", nome: "Dono 2", email: "dono2@gestao", senha: "senha-forte-1" });

vehicles.upsert({ id: "G1", store_id: loja.id, marca: "Chevrolet", modelo: "Tracker", versao: "Premier 1.2 Turbo", ano_fab: 2022, ano_modelo: 2023, km: 31000, preco: 119900, fipe: 115000, cambio: "Automático", combustivel: "Flex", fotos: [{ url: "/uploads/x.jpg" }] } as any);
vehicles.upsert({ id: "G2", store_id: loja.id, marca: "Fiat", modelo: "Argo", versao: "Drive 1.0", ano_fab: 2021, ano_modelo: 2021, km: 52000, preco: 64900, cambio: "Manual", combustivel: "Flex" } as any);
vehicles.upsert({ id: "M1", store_id: loja.id, marca: "Honda", modelo: "CG 160", versao: "Fan", ano_fab: 2025, ano_modelo: 2025, km: 0, preco: 17900, carroceria: "Moto street" } as any);
vehicles.upsert({ id: "SEMPRECO", store_id: loja.id, marca: "VW", modelo: "Gol", ano_modelo: 2015 } as any);

const app = Fastify({ rewriteUrl: (req) => rewriteForDomain(req as any) });
await app.register(multipart);
registerLoja(app);
registerSite(app);
await app.ready();
const h = (u: { id: number }) => ({ cookie: `arranque_sessao=${encodeURIComponent(issueToken(u.id))}` });
const call = (u: { id: number }, method: string, url: string, payload?: unknown) => app.inject({ method: method as any, url, headers: h(u), payload: payload as any });

test("fila da vez: entra, recebe na ordem, vai para o fim e repassa quando o prazo vence", async () => {
  setConfig(loja.id, "fila", { ativa: true, prazo_aceite_min: 5, repassar_automatico: true, max_repasses: 3, penalizar_quem_perde: true });
  for (const u of [ana, beto, caio]) {
    assert.equal((await call(u, "POST", "/api/fila/status", { status: "disponivel" })).statusCode, 200);
    await new Promise((r) => setTimeout(r, 5));
  }
  // vendedor não muda o status de outro
  assert.equal((await call(ana, "POST", "/api/fila/status", { status: "fora", user_id: beto.id })).statusCode, 403);

  const c1 = contacts.ensure(loja.id, "5521911110001", "Cliente 1");
  const r1 = await handoff(c1, "pronto_para_negociar", "Quer o Tracker", false);
  assert.equal(r1.vendedor, "Ana", "primeiro da fila recebe");
  const c2 = contacts.ensure(loja.id, "5521911110002", "Cliente 2");
  assert.equal((await handoff(c2, "simulacao_pronta", "Simulação", false)).vendedor, "Beto");

  const q = (await call(dono, "GET", "/api/fila")).json();
  assert.deepEqual(
    q.quadro.filter((x: any) => x.status === "disponivel").map((x: any) => x.nome),
    ["Caio", "Ana", "Beto"],
    "quem recebeu foi para o fim",
  );
  assert.equal(q.pendentes.length, 2);
  // vendedor só vê os dele
  assert.equal((await call(ana, "GET", "/api/fila")).json().pendentes.length, 1);

  // Beto não pode assumir o lead da Ana; Ana assume
  const aAna = fila.abertaDoContato(c1.id)!;
  assert.equal((await call(beto, "POST", `/api/fila/${aAna.id}/assumir`)).statusCode, 403);
  assert.equal((await call(ana, "POST", `/api/fila/${aAna.id}/assumir`)).json().status, "aceito");

  // prazo do Beto vence: passa para o Caio (próximo), Beto vai para o fim
  const aBeto = fila.abertaDoContato(c2.id)!;
  db.prepare("UPDATE fila_atribuicoes SET prazo_em = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), aBeto.id);
  await filaTick();
  const nova = fila.abertaDoContato(c2.id)!;
  assert.equal(users.get(nova.user_id!)!.nome, "Caio");
  assert.equal(nova.tentativa, 2);
  assert.equal(fila.get(aBeto.id)!.status, "repassado");

  // ninguém disponível: fica esperando e vai para o primeiro que entrar
  for (const u of [ana, beto, caio]) await call(u, "POST", "/api/fila/status", { status: "fora" });
  db.prepare("UPDATE users SET recebe_leads = 0 WHERE store_id = ?").run(loja.id);
  const c3 = contacts.ensure(loja.id, "5521911110003", "Cliente 3");
  const r3 = fila.atribuir(loja.id, c3.id, "site", "lead_site", "Contato do site");
  assert.equal(r3.atribuicao.status, "sem_vendedor");
  await call(beto, "POST", "/api/fila/status", { status: "disponivel" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(users.get(fila.abertaDoContato(c3.id)!.user_id!)!.nome, "Beto");
  db.prepare("UPDATE users SET recebe_leads = 1 WHERE store_id = ?").run(loja.id);
});

test("venda: custos, comissão, troca no estoque, contrato, lucro e DRE", async () => {
  assert.equal((await call(dono, "POST", "/api/veiculos/G1/custos", { tipo: "compra", valor: 95000, data: "2026-10-01", lancar: true, pago: true })).statusCode, 200);
  await call(dono, "POST", "/api/veiculos/G1/custos", { tipo: "preparacao", valor: 2500, descricao: "Polimento e pneus", data: "2026-10-05" });
  await call(dono, "PATCH", "/api/veiculos/G1/documentos", { placa: "abc1d23", chassi: "9BG123456789XYZ12", renavam: "01234567890", entrada_em: "2026-10-01" });
  // outra loja não mexe
  assert.equal((await call(donoOutra, "POST", "/api/veiculos/G1/custos", { tipo: "compra", valor: 1 })).statusCode, 404);

  const venda = (
    await call(dono, "POST", "/api/vendas", {
      vehicle_id: "G1",
      vendedor_id: ana.id,
      data: "2026-11-10",
      valor_venda: 118000,
      forma_pagamento: "troca_mais_financiamento",
      entrada: 10000,
      valor_financiado: 68000,
      banco: "Santander",
      troca: { marca: "Hyundai", modelo: "HB20", ano: 2018, placa: "XYZ9A88", km: 80000, valor: 40000, entrar_no_estoque: true },
      comissao: 1200,
      cliente: { nome: "Maria Souza", tipo_pessoa: "fisica", doc: "123.456.789-09", cep: "22790-000", logradouro: "Av. das Américas", numero: "500", bairro: "Barra da Tijuca", municipio: "Rio de Janeiro", uf: "RJ" },
    })
  ).json();
  assert.ok(venda.id, JSON.stringify(venda));
  assert.equal(venda.cliente.doc, "12345678909", "CPF guardado e devolvido só para quem tem acesso");
  assert.equal(vehicles.get("G1")!.status, "vendido");
  // vender de novo é bloqueado
  assert.equal((await call(dono, "POST", "/api/vendas", { vehicle_id: "G1", data: "2026-11-10", valor_venda: 1, forma_pagamento: "a_vista", cliente: { nome: "Outro Cliente" } })).statusCode, 409);
  // a troca entrou no estoque com custo de compra
  const troca = db.prepare("SELECT * FROM vehicles WHERE store_id = ? AND modelo = 'HB20'").get(loja.id) as any;
  assert.ok(troca);
  assert.equal((db.prepare("SELECT SUM(valor) v FROM veiculo_custos WHERE vehicle_id = ?").get(troca.id) as any).v, 40000);

  const contrato = await call(dono, "GET", `/api/vendas/${venda.id}/contrato`);
  assert.match(contrato.body, /CONTRATO DE COMPRA E VENDA/);
  assert.match(contrato.body, /123\.456\.789-09/);
  assert.match(contrato.body, /9BG123456789XYZ12/);

  const lucro = (await call(dono, "GET", "/api/financeiro/lucro")).json();
  const g1 = lucro.find((x: any) => x.id === "G1");
  assert.equal(g1.custos.total, 95000 + 2500 + 1200);
  assert.equal(g1.lucro, 118000 - 98700);
  assert.equal(g1.realizado, true);
  assert.equal(g1.dias, 40);

  const fin = (await call(dono, "GET", "/api/financeiro?mes=2026-11")).json();
  assert.equal(fin.dre.receita_vendas, 118000);
  assert.equal(fin.dre.custo_veiculos, 97500);
  assert.equal(fin.dre.comissoes, 1200);
  assert.equal(fin.dre.resultado, 118000 - 97500 - 1200);
  // receita em dinheiro = venda - troca
  const rec = (await call(dono, "GET", "/api/financeiro/lancamentos?tipo=receita")).json();
  assert.equal(rec[0].valor, 78000);

  // vendedor não vê financeiro
  assert.equal((await call(ana, "GET", "/api/financeiro")).statusCode, 403);
  // vendedor vê só as vendas dele
  assert.equal((await call(beto, "GET", "/api/vendas")).json().vendas.length, 0);
  assert.equal((await call(ana, "GET", "/api/vendas")).json().vendas.length, 1);
});

test("NF-e em modo demonstração: pendências, emissão, DANFE, XML e cancelamento", async () => {
  const vendaId = (db.prepare("SELECT id FROM vendas WHERE store_id = ?").get(loja.id) as any).id;
  // cliente sem endereço → pendência
  const pend = await call(dono, "POST", "/api/notas/emitir", { tipo: "saida", venda_id: vendaId, cliente: { nome: "Maria Souza", tipo_pessoa: "fisica", doc: "12345678909" } });
  assert.equal(pend.statusCode, 422);
  assert.match(pend.json().erro, /endereço completo do cliente/);

  const n = (await call(dono, "POST", "/api/notas/emitir", { tipo: "saida", venda_id: vendaId })).json();
  assert.equal(n.status, "autorizada");
  assert.equal(n.demo, 1);
  assert.equal(n.chave.length, 44);
  // não emite duas para a mesma venda
  assert.equal((await call(dono, "POST", "/api/notas/emitir", { tipo: "saida", venda_id: vendaId })).statusCode, 409);

  const danfe = await call(dono, "GET", `/api/notas/${n.id}/danfe`);
  assert.match(danfe.body, /SEM VALOR FISCAL/);
  assert.match(danfe.body, /Placa: ABC1D23/);
  const xml = await call(dono, "GET", `/api/notas/${n.id}/xml`);
  assert.match(xml.body, /<CFOP>5102<\/CFOP>/);

  assert.equal((await call(dono, "POST", `/api/notas/${n.id}/cancelar`, { justificativa: "curta" })).statusCode, 409);
  assert.equal((await call(dono, "POST", `/api/notas/${n.id}/cancelar`, { justificativa: "Venda desfeita a pedido do cliente" })).statusCode, 200);
  const lista = (await call(dono, "GET", "/api/notas")).json();
  assert.equal(lista.demo, true);
  assert.equal(lista.notas[0].status, "cancelada");
  assert.ok(lista.pendencias.includes("CNPJ da loja"));
  // configuração fiscal guarda token sem devolver
  const cfg = (await call(dono, "PUT", "/api/notas/config", { ...lista.fiscal, token: "token-secreto", cnpj: "12345678000199" })).json();
  assert.equal(cfg.token_configurado, true);
  assert.equal(cfg.token_enc, undefined);
  assert.ok(!JSON.stringify(cfg).includes("token-secreto"));
  await call(dono, "PUT", "/api/notas/config", { ...lista.fiscal, remover_token: true });
  assert.equal((await call(ana, "GET", "/api/notas")).statusCode, 403);
});

test("conciliação OFX acha o lançamento pelo valor e data", async () => {
  await call(dono, "POST", "/api/financeiro/lancamentos", { tipo: "despesa", categoria: "aluguel", descricao: "Aluguel novembro", valor: 8500, vencimento: "2026-11-05" });
  const ofx = `OFXHEADER:100\n<OFX><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261106120000<TRNAMT>-8500.00<FITID>A1<MEMO>PIX ALUGUEL</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261107<TRNAMT>350,00<FITID>A2<MEMO>TED RECEBIDA</STMTTRN></BANKTRANLIST></OFX>`;
  assert.equal(parseOfx(ofx).length, 2);
  const r = (await call(dono, "POST", "/api/financeiro/ofx", { texto: ofx })).json();
  assert.equal(r.transacoes[0].situacao, "sugerido");
  assert.equal(r.transacoes[1].situacao, "sem_par");
  const ok = (
    await call(dono, "POST", "/api/financeiro/conciliar", {
      itens: [
        { ...r.transacoes[0], lancamento_id: r.transacoes[0].lancamento_id },
        { ...r.transacoes[1], lancamento_id: null, criar: { categoria: "outras_receitas" } },
      ],
    })
  ).json();
  assert.equal(ok.conciliados, 2);
  const again = (await call(dono, "POST", "/api/financeiro/ofx", { texto: ofx })).json();
  assert.deepEqual(
    again.transacoes.map((t: any) => t.situacao),
    ["conciliado", "conciliado"],
  );
});

test("avaliação: valor sugerido, assinatura e compra para o estoque", async () => {
  assert.equal(valorSugerido({ fipe: 60000, media_anuncios: 64000, custos: [{ descricao: "Pneus", valor: 2000 }], margem: 6000, checklist: {} }), 54000);
  assert.equal(valorSugerido({ fipe: null, media_anuncios: null, custos: [], margem: null, checklist: {} }), null);
  const a = (
    await call(ana, "POST", "/api/avaliacoes", {
      cliente_nome: "João",
      placa: "KXP1B22",
      marca: "Toyota",
      modelo: "Corolla",
      ano_modelo: 2019,
      km: 70000,
      checklist: { pneus: "ruim", motor: "ok" },
      fipe: 90000,
      custos: [{ descricao: "Pneus", valor: 2400 }],
      margem: 9000,
    })
  ).json();
  assert.ok(a.id, JSON.stringify(a));
  assert.equal(a.valor_sugerido, Math.round((90000 - 2400 - 9000 - 90000 * 0.015) / 100) * 100);
  assert.equal((await call(ana, "POST", `/api/avaliacoes/${a.id}/assinatura`, { assinatura: "xyz" })).statusCode, 400);
  const s = (await call(ana, "POST", `/api/avaliacoes/${a.id}/assinatura`, { assinatura: "data:image/png;base64,iVBORw0KGgo=" })).json();
  assert.equal(s.status, "aceita");
  assert.match((await call(ana, "GET", `/api/avaliacoes/${a.id}/termo`)).body, /Pneus e estepe/);
  // vendedor não compra; dono compra
  assert.equal((await call(ana, "POST", `/api/avaliacoes/${a.id}/comprar`, { valor: 76000 })).statusCode, 403);
  const c = (await call(dono, "POST", `/api/avaliacoes/${a.id}/comprar`, { valor: 76000 })).json();
  assert.ok(c.vehicle_id);
  assert.equal(vehicles.get(c.vehicle_id)!.modelo, "Corolla");
  assert.equal((db.prepare("SELECT SUM(valor) v FROM veiculo_custos WHERE vehicle_id = ? AND tipo='compra'").get(c.vehicle_id) as any).v, 76000);
});

test("site automático: home, catálogos separados, página do veículo, lead vai para a fila, feeds", async () => {
  setConfig(loja.id, "site", { whatsapp: "21974918991" });
  const home = await app.inject({ url: "/loja/loja-gestao" });
  assert.equal(home.statusCode, 200);
  assert.match(home.body, /Seu próximo veículo começa aqui/);
  assert.match(home.body, /Carros/);
  assert.match(home.body, /Motos/);
  assert.ok(!home.body.includes("Gol"), "sem preço não aparece no site");

  const carros = await app.inject({ url: "/loja/loja-gestao/carros?precoMax=80000" });
  assert.match(carros.body, /Argo/);
  assert.ok(!carros.body.includes(">CG 160<"), "moto fica no catálogo de motos");
  const motos = await app.inject({ url: "/loja/loja-gestao/motos" });
  assert.match(motos.body, /CG 160/);

  const link = home.body.match(/href="(\/loja\/loja-gestao\/veiculo\/[^"]+)"/)![1];
  const det = await app.inject({ url: link });
  assert.equal(det.statusCode, 200);
  assert.match(det.body, /application\/ld\+json/);
  assert.match(det.body, /wa\.me/);

  await call(caio, "POST", "/api/fila/status", { status: "disponivel" });
  const post = await app.inject({ method: "POST", url: "/loja/loja-gestao/contato", headers: { "content-type": "application/x-www-form-urlencoded" }, payload: "nome=Paula+Lima&telefone=(21)+98888-7777&mensagem=Tenho+troca&veiculo=G2" });
  assert.equal(post.statusCode, 302);
  const ct = contacts.byWaId(loja.id, "5521988887777")!;
  assert.equal(ct.origem, "site");
  const at = fila.abertaDoContato(ct.id)!;
  assert.equal(at.origem, "site");
  assert.match(at.resumo!, /Argo/);

  // domínio próprio
  setConfig(loja.id, "site", { dominio: "https://www.lojagestao.com.br/" });
  const dom = await app.inject({ url: "/carros", headers: { host: "lojagestao.com.br" } });
  assert.equal(dom.statusCode, 200);
  assert.match(dom.body, /href="\/carros"/);
  assert.ok(!dom.body.includes("/loja/loja-gestao/carros"));
  // a API continua respondendo no domínio próprio
  assert.equal((await app.inject({ url: "/api/site", headers: { host: "lojagestao.com.br", ...h(dono) } })).statusCode, 200);
  // outra loja não pode usar o mesmo domínio
  const conf = (await call(donoOutra, "GET", "/api/site")).json();
  assert.equal((await call(donoOutra, "PUT", "/api/site", { ...conf.site, dominio: "lojagestao.com.br" })).statusCode, 409);

  const xml = await app.inject({ url: "/feed/loja-gestao/estoque.xml" });
  assert.match(xml.body, /<modelo>Argo<\/modelo>/);
  assert.ok(!xml.body.includes("Tracker"), "vendido sai do feed");
  await call(dono, "PATCH", "/api/veiculos/G2/documentos", { anunciar_portais: false });
  assert.ok(!(await app.inject({ url: "/feed/loja-gestao/meta.csv" })).body.includes("Argo"));
  assert.equal((await app.inject({ url: "/site-assets/saira-latin-400-normal.woff2" })).statusCode, 200);
});
