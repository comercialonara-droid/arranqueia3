/** Dados de demonstração da gestão da loja (fila, vendas, financeiro, notas, avaliações, site). Uso: DATA_DIR=... tsx server/src/scripts/demo-gestao.ts */
import { db } from "../loja/schema.js";
import { contacts, stores, users, vehicles } from "../db/repos.js";
import { setConfig } from "../loja/config.js";
import { fila } from "../loja/fila.js";
import { custos, lancamentos, vendas } from "../loja/financeiro.js";
import { avaliacoes } from "../loja/avaliacao.js";
import { emitir } from "../loja/nfe.js";

const loja = stores.all()[0];
const id = loja.id;
const d = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10);
const ensureUser = (nome: string, email: string) => users.byEmail(email) ?? users.create({ store_id: id, role: "vendedor", nome, email, senha: "demo12345", recebe_leads: true });
const beto = users.forStore(id).find((u) => u.nome === "Beto")!;
const ana = ensureUser("Ana", "ana@lojamodelo");
const caio = ensureUser("Caio", "caio@lojamodelo");

// preços, FIPE, documentos e tempo de estoque
const info: Record<string, [number, number, number, string]> = {
  "lexus-rx350-f-sport": [75900, 79800, 74, "RIO2A19"],
  "toyota-corolla-xei-2022": [115900, 112300, 18, "KXP4F21"],
  "honda-city-2014": [52900, 55100, 95, "LQT8J33"],
  "ford-ecosport-storm-2019": [74900, 71200, 41, "PYH1C02"],
  "chevrolet-s10-lt-2014": [89900, 94600, 66, "KOS3B44"],
  "chevrolet-tracker-premier-2022": [119900, 116800, 12, "RJX9D11"],
  "chevrolet-tracker-midnight-2019": [86900, 84100, 33, "LUM7E55"],
  "chevrolet-prisma-ltz-2019": [64900, 63800, 52, "PXZ5G66"],
  "toyota-yaris-xs-sedan-2019": [71900, 70500, 27, "QRC6H77"],
};
for (const [vid, [preco, fipe, dias, placa]] of Object.entries(info)) {
  const v = vehicles.get(vid, id);
  if (!v) continue;
  vehicles.upsert({ ...v, preco, fipe, status: "disponivel" });
  db.prepare("UPDATE vehicles SET entrada_em = ?, placa = ?, chassi = ?, renavam = ?, vendido_em = NULL WHERE id = ?").run(d(dias), placa, `9BG${Math.random().toString(36).slice(2, 16).toUpperCase()}`.slice(0, 17), String(10000000000 + Math.floor(Math.random() * 8e9)), vid);
  if (!custos.list(id, vid).length) {
    custos.add(id, vid, { tipo: "compra", valor: Math.round((preco * 0.8) / 100) * 100, data: d(dias), lancar: true, pago: true });
    custos.add(id, vid, { tipo: "preparacao", descricao: "Polimento, higienização e revisão", valor: 1400 + Math.round(Math.random() * 1800), data: d(Math.max(0, dias - 3)), lancar: true, pago: true });
    custos.add(id, vid, { tipo: "despachante", valor: 650, data: d(Math.max(0, dias - 5)), lancar: true, pago: true });
  }
}

// vendas do mês (2 carros novos no estoque para vender)
const novos: [string, string, string, string, number, number, number][] = [
  ["hb20-2021-demo", "Hyundai", "HB20", "Vision 1.0", 2021, 67900, 38],
  ["onix-2022-demo", "Chevrolet", "Onix", "LT 1.0 Turbo", 2022, 82900, 21],
  ["compass-2020-demo", "Jeep", "Compass", "Longitude 2.0 Flex", 2020, 124900, 46],
];
for (const [vid, marca, modelo, versao, ano, preco, dias] of novos) {
  if (vehicles.get(vid)) continue;
  vehicles.upsert({ id: vid, store_id: id, marca, modelo, versao, ano_fab: ano, ano_modelo: ano, km: 42000, preco, fipe: preco * 0.98, cambio: "Automático", combustivel: "Flex" } as any);
  db.prepare("UPDATE vehicles SET entrada_em = ?, placa = ?, chassi = ?, renavam = ? WHERE id = ?").run(d(dias), `SLV${ano % 10}A${dias}`, `9BW${vid.replace(/\W/g, "").toUpperCase()}12345`.slice(0, 17), "01234567890", vid);
  custos.add(id, vid, { tipo: "compra", valor: Math.round(preco * 0.79), data: d(dias), lancar: true, pago: true });
  custos.add(id, vid, { tipo: "preparacao", valor: 1900, data: d(dias - 2), lancar: true, pago: true });
}
const end = { cep: "22790-701", logradouro: "Av. das Américas", numero: "4666", bairro: "Barra da Tijuca", municipio: "Rio de Janeiro", uf: "RJ" };
if (!vendas.list(id).length) {
  vendas.create(id, { vehicle_id: "hb20-2021-demo", vendedor_id: ana.id, data: d(9), valor_venda: 66500, forma_pagamento: "financiamento", entrada: 15000, valor_financiado: 51500, banco: "Santander", comissao: 800, cliente: { nome: "Juliana Ferreira Costa", tipo_pessoa: "fisica", doc: "52998224725", telefone: "(21) 98765-4321", ...end }, troca: null, contact_id: null, observacoes: null, receita_paga: true } as any, null);
  vendas.create(id, { vehicle_id: "onix-2022-demo", vendedor_id: beto.id, data: d(4), valor_venda: 81500, forma_pagamento: "troca_mais_financiamento", entrada: 5000, valor_financiado: 38500, banco: "BV", troca: { marca: "Fiat", modelo: "Uno", ano: 2016, placa: "KTR2B19", km: 98000, valor: 38000, entrar_no_estoque: true }, comissao: 900, cliente: { nome: "Rafael Souza Lima", tipo_pessoa: "fisica", doc: "16899535009", telefone: "(21) 99654-1122", ...end, numero: "1200" }, contact_id: null, observacoes: null } as any, null);
  vendas.create(id, { vehicle_id: "compass-2020-demo", vendedor_id: ana.id, data: d(1), valor_venda: 122000, forma_pagamento: "a_vista", comissao: 1300, cliente: { nome: "Patrícia Mendes", tipo_pessoa: "fisica", doc: "11144477735", telefone: "(21) 97777-0001", ...end, numero: "88" }, troca: null, contact_id: null, observacoes: null } as any, null);
}
// despesas fixas do mês
if (!lancamentos.list(id, { tipo: "despesa" }).some((l) => l.categoria === "aluguel")) {
  const m = new Date().toISOString().slice(0, 8);
  lancamentos.create(id, { tipo: "despesa", categoria: "aluguel", descricao: "Aluguel do pátio", valor: 9500, vencimento: `${m}05`, pago_em: `${m}05` });
  lancamentos.create(id, { tipo: "despesa", categoria: "folha", descricao: "Salários do time", valor: 14800, vencimento: `${m}05`, pago_em: `${m}05` });
  lancamentos.create(id, { tipo: "despesa", categoria: "marketing", descricao: "Anúncios Meta", valor: 6000, vencimento: `${m}10`, pago_em: `${m}10` });
  lancamentos.create(id, { tipo: "despesa", categoria: "contas_fixas", descricao: "Luz, água e internet", valor: 1350, vencimento: `${m}20` });
  lancamentos.create(id, { tipo: "receita", categoria: "retorno_financiamento", descricao: "Retorno Santander (financiamentos do mês)", valor: 2300, vencimento: `${m}28` });
  lancamentos.create(id, { tipo: "despesa", categoria: "impostos", descricao: "DAS Simples Nacional", valor: 3100, vencimento: d(2) });
}

// notas (modo demonstração)
setConfig(id, "fiscal", { cnpj: "12.345.678/0001-90", inscricao_estadual: "12345678", razao_social: "Loja Modelo Veículos Ltda", nome_fantasia: "Loja Modelo Veículos", logradouro: "Av. das Américas", numero: "1000", bairro: "Barra da Tijuca", municipio: "Rio de Janeiro", uf: "RJ", cep: "22640-100" });
const vs = vendas.list(id);
for (const v of vs.slice(1)) if (!v.nf_status) await emitir({ storeId: id, tipo: "saida", vehicleId: v.vehicle_id, cliente: vendas.get(v.id, id)!.cliente, valor: v.valor_venda, vendaId: v.id, forma: v.forma_pagamento });

// avaliações
if (!avaliacoes.list(id).length) {
  const fotos = (vehicles.get("chevrolet-tracker-midnight-2019")?.fotos ?? []).slice(0, 3).map((f) => ({ url: f.url }));
  avaliacoes.save(id, { cliente_nome: "Marcelo Antunes", cliente_telefone: "(21) 98111-2233", placa: "LMN4C56", marca: "Volkswagen", modelo: "T-Cross", versao: "Comfortline 200 TSI", ano_fab: 2020, ano_modelo: 2021, km: 58000, cor: "Branco", combustivel: "Flex", fipe: 103500, media_anuncios: 108900, custos: [{ descricao: "Par de pneus dianteiros", valor: 1800 }, { descricao: "Martelinho de ouro, porta traseira", valor: 450 }], margem: 11000, checklist: { lataria: "atencao", pintura: "ok", pneus: "ruim", motor: "ok", cambio: "ok", interior: "ok", ar: "ok", documento: "ok", chave: "ok" }, fotos, status: "ofertada", valor_ofertado: 89000 } as any, undefined, ana.id);
  avaliacoes.save(id, { cliente_nome: "Fernanda Reis", placa: "PQR1A23", marca: "Honda", modelo: "HR-V", versao: "EXL 1.8", ano_fab: 2018, ano_modelo: 2018, km: 77000, fipe: 96800, media_anuncios: 99500, custos: [{ descricao: "Revisão 80 mil", valor: 1600 }], checklist: { lataria: "ok", pintura: "ok", pneus: "ok", motor: "ok", cambio: "atencao" }, status: "rascunho" } as any, undefined, beto.id);
}

// fila: time na loja e leads chegando
setConfig(id, "fila", { ativa: true, prazo_aceite_min: 5 });
setConfig(id, "site", {
  whatsapp: "21993047271",
  telefones: "(21) 3333-4444",
  cnpj: "12.345.678/0001-90",
  chamada_topo: "Seminovos selecionados",
  titulo: "Seu próximo carro está aqui.",
  subtitulo: "Seminovos revisados, com procedência e garantia. Financiamos com e sem entrada e avaliamos seu usado na troca.",
  depoimentos: [
    { autor: "Juliana F.", texto: "Atendimento rápido até no domingo à noite. Fechei o HB20 em dois dias, tudo explicado.", handle: "juliana.fc" },
    { autor: "Rafael S.", texto: "Avaliaram meu Uno na hora e pagaram justo. Saí de Onix no mesmo dia.", handle: "rafa.slima" },
    { autor: "Patrícia M.", texto: "Loja séria, carro impecável e documentação sem dor de cabeça.", handle: "" },
  ],
});
const st = (u: { id: number }, s: "disponivel" | "pausa" | "fora", minAgo: number) =>
  db.prepare(`INSERT INTO fila_vendedores (store_id, user_id, status, vez_desde, status_desde) VALUES (?,?,?,?,?) ON CONFLICT(store_id,user_id) DO UPDATE SET status=excluded.status, vez_desde=excluded.vez_desde, status_desde=excluded.status_desde`).run(id, u.id, s, new Date(Date.now() - minAgo * 60_000).toISOString(), new Date(Date.now() - minAgo * 60_000).toISOString());
st(ana, "disponivel", 50);
st(caio, "disponivel", 35);
st(beto, "disponivel", 80);
const ag = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
if (!(db.prepare("SELECT COUNT(*) n FROM fila_atribuicoes WHERE store_id = ?").get(id) as any).n) {
  const cs = (db.prepare("SELECT id FROM contacts WHERE store_id = ? AND channel = 'whatsapp' ORDER BY id DESC LIMIT 8").all(id) as any[]).map((r) => r.id);
  const hist = [
    [cs[2], ana, "ia", "Qualificado: quer o Corolla, entrada de R$ 30 mil e financiamento em 48x", "aceito", 190, 2.1],
    [cs[3], caio, "site", "Pediu contato sobre Chevrolet Tracker Premier 2022", "aceito", 150, 4.4],
    [cs[4], beto, "ia", "Simulação pronta: Yaris, CNH ok, troca Gol 2015", "repassado", 120, null],
    [cs[4], ana, "repasse", "Simulação pronta: Yaris, CNH ok, troca Gol 2015", "aceito", 115, 1.2],
    [cs[5], caio, "ia", "Quer agendar visita para ver a S10 no sábado", "aceito", 70, 3.0],
  ] as const;
  for (const [cid, u, origem, resumo, status, min, aceite] of hist) {
    if (!cid) continue;
    db.prepare("INSERT INTO fila_atribuicoes (store_id, contact_id, user_id, origem, resumo, status, criado_em, prazo_em, aceito_em, encerrado_em, tentativa) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(
      id, cid, u.id, origem, resumo, status, ag(min), ag(min - 5), aceite ? ag(min - aceite) : null, status === "repassado" ? ag(min - 5) : null, origem === "repasse" ? 2 : 1,
    );
  }
  // dois leads esperando agora
  if (cs[0]) db.prepare("INSERT INTO fila_atribuicoes (store_id, contact_id, user_id, origem, motivo, resumo, status, criado_em, prazo_em) VALUES (?,?,?,?,?,?,?,?,?)").run(id, cs[0], caio.id, "ia", "pronto_para_negociar", "Qualificado: quer o Lexus RX350, pagamento à vista, pediu desconto", "aguardando", ag(1.5), new Date(Date.now() + 3.5 * 60_000).toISOString());
  if (cs[1]) db.prepare("INSERT INTO fila_atribuicoes (store_id, contact_id, user_id, origem, motivo, resumo, status, criado_em, prazo_em) VALUES (?,?,?,?,?,?,?,?,?)").run(id, cs[1], ana.id, "site", "lead_site", "Pediu contato sobre Chevrolet Prisma LTZ 2019 · \"tenho um Palio 2012 para dar na troca\"", "aguardando", ag(0.5), new Date(Date.now() + 4.5 * 60_000).toISOString());
  db.prepare("UPDATE fila_vendedores SET vez_desde = ? WHERE user_id = ?").run(ag(30), caio.id);
  db.prepare("UPDATE fila_vendedores SET vez_desde = ? WHERE user_id = ?").run(ag(10), ana.id);
}
console.log("ok", { vendas: vendas.list(id).length, fila: fila.pendentes(id).length });
