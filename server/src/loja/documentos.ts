import { getConfig } from "./config.js";
import { FORMAS, type Venda } from "./financeiro.js";
import { stores, users, vehicleTitle } from "../db/repos.js";
import { getSettings } from "../db/settings.js";
import { db } from "./schema.js";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const brl = (n: number | null | undefined) => (n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
const fmtDoc = (d: string) => {
  const x = d.replace(/\D/g, "");
  if (x.length === 11) return x.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (x.length === 14) return x.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return d;
};

/** Contrato de compra e venda de veículo usado, pronto para imprimir e assinar. Modelo para a loja revisar com o advogado. */
export function contratoVenda(v: Venda) {
  const ve = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(v.vehicle_id) as any;
  const loja = stores.get(v.store_id);
  const s = getSettings(v.store_id);
  const fiscal = getConfig(v.store_id, "fiscal");
  const site = getConfig(v.store_id, "site");
  const vendedor = v.vendedor_id ? users.get(v.vendedor_id) : null;
  const c = v.cliente;
  const end = [c.logradouro, c.numero, c.complemento, c.bairro, c.municipio && `${c.municipio}/${c.uf ?? ""}`, c.cep && `CEP ${c.cep}`].filter(Boolean).join(", ");
  const lojaNome = fiscal.razao_social || loja?.nome || s.loja.nome;
  const lojaDoc = fiscal.cnpj || site.cnpj;
  const lojaEnd = fiscal.logradouro ? `${fiscal.logradouro}, ${fiscal.numero} · ${fiscal.bairro} · ${fiscal.municipio}/${fiscal.uf}` : s.loja.endereco;
  const pagamento = [
    `Forma: ${FORMAS[v.forma_pagamento] ?? v.forma_pagamento}`,
    v.entrada ? `Entrada: ${brl(v.entrada)}` : null,
    v.valor_financiado ? `Valor financiado: ${brl(v.valor_financiado)}${v.banco ? ` (${esc(v.banco)})` : ""}, sujeito à aprovação de crédito pela instituição financeira` : null,
    v.troca ? `Veículo recebido na troca: ${esc(v.troca.marca)} ${esc(v.troca.modelo)} ${v.troca.ano ?? ""}${v.troca.placa ? `, placa ${esc(v.troca.placa)}` : ""}, avaliado em ${brl(v.troca.valor)}` : null,
  ].filter(Boolean);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Contrato de compra e venda · ${esc(vehicleTitle(ve))}</title>
<style>@page{size:A4;margin:18mm}body{font:13px/1.6 Georgia,"Times New Roman",serif;color:#111;max-width:760px;margin:24px auto;padding:0 16px}
h1{font:700 18px Arial,sans-serif;text-align:center;letter-spacing:.02em;margin:0 0 4px}p.sub{text-align:center;color:#555;font:12px Arial;margin:0 0 22px}
h2{font:700 13px Arial,sans-serif;margin:20px 0 6px;text-transform:uppercase;letter-spacing:.04em}table{width:100%;border-collapse:collapse;font:12.5px Arial}td{border:1px solid #bbb;padding:6px 8px;vertical-align:top}td b{display:block;font-size:10px;color:#555;text-transform:uppercase}
ol{padding-left:20px}li{margin:6px 0}.ass{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:56px}.ass div{border-top:1px solid #111;padding-top:6px;text-align:center;font:12px Arial}
.nota{font:11px Arial;color:#666;margin-top:28px;border-top:1px dashed #bbb;padding-top:8px}.print{position:fixed;right:16px;top:16px;font:600 13px Arial;padding:8px 14px;border-radius:6px;border:0;background:#111;color:#fff;cursor:pointer}@media print{.print,.nota{display:none}}</style></head><body>
<button class="print" onclick="print()">Imprimir</button>
<h1>CONTRATO DE COMPRA E VENDA DE VEÍCULO USADO</h1><p class="sub">Venda nº ${v.id} · ${data(v.data)}</p>
<h2>Vendedora</h2><table><tr><td><b>Razão social</b>${esc(lojaNome)}</td><td><b>CNPJ</b>${esc(lojaDoc ? fmtDoc(lojaDoc) : "")}</td></tr><tr><td colspan="2"><b>Endereço</b>${esc(lojaEnd)}</td></tr></table>
<h2>Comprador(a)</h2><table><tr><td><b>Nome</b>${esc(c.nome)}</td><td><b>${c.tipo_pessoa === "juridica" ? "CNPJ" : "CPF"}</b>${esc(fmtDoc(c.doc ?? ""))}</td></tr>
<tr><td><b>RG</b>${esc(c.rg ?? "")}</td><td><b>Telefone / e-mail</b>${esc([c.telefone, c.email].filter(Boolean).join(" · "))}</td></tr><tr><td colspan="2"><b>Endereço</b>${esc(end)}</td></tr></table>
<h2>Veículo</h2><table><tr><td><b>Marca / modelo / versão</b>${esc(vehicleTitle(ve))}</td><td><b>Cor</b>${esc(ve.cor ?? "")}</td></tr>
<tr><td><b>Placa</b>${esc(ve.placa ?? "")}</td><td><b>Quilometragem</b>${ve.km != null ? `${Number(ve.km).toLocaleString("pt-BR")} km` : ""}</td></tr>
<tr><td><b>Chassi</b>${esc(ve.chassi ?? "")}</td><td><b>Renavam</b>${esc(ve.renavam ?? "")}</td></tr></table>
<h2>Preço e pagamento</h2><p>Valor total da venda: <b>${brl(v.valor_venda)}</b>.</p><ul>${pagamento.map((p) => `<li>${p}</li>`).join("")}</ul>
<h2>Cláusulas</h2><ol>
<li>O(A) COMPRADOR(A) declara ter examinado o veículo, feito test-drive se quis e recebido o veículo no estado em que se encontra, com a quilometragem informada acima.</li>
<li>A VENDEDORA garante o motor e o câmbio pelo prazo legal de 90 (noventa) dias a partir da entrega, nos termos do Código de Defesa do Consumidor, salvo mau uso, acidente ou falta de manutenção.</li>
<li>A VENDEDORA declara que o veículo está livre de ônus, multas, débitos de IPVA e licenciamento até a data de entrega. Débitos com fato gerador posterior à entrega são do(a) COMPRADOR(A).</li>
<li>A partir da entrega, o(a) COMPRADOR(A) responde civil e criminalmente pelo uso do veículo, inclusive por multas de trânsito, e se compromete a fazer a transferência no prazo de 30 dias previsto no Código de Trânsito Brasileiro.</li>
<li>Em pagamento financiado, a venda fica condicionada à aprovação do crédito. Se o crédito não for aprovado, as partes podem desfazer o negócio sem multa, com devolução dos valores pagos.</li>
${v.troca ? "<li>O veículo recebido na troca é entregue livre de ônus e débitos; o proprietário anterior responde por multas e débitos até a data desta entrega.</li>" : ""}
${v.observacoes ? `<li>${esc(v.observacoes)}</li>` : ""}
<li>Fica eleito o foro da comarca da sede da VENDEDORA para resolver qualquer questão deste contrato.</li></ol>
<p>${esc(fiscal.municipio || s.loja.cidade || "")}, ${data(v.data)}.</p>
<div class="ass"><div>${esc(lojaNome)}<br>Vendedora${vendedor ? ` · atendido por ${esc(vendedor.nome)}` : ""}</div><div>${esc(c.nome)}<br>Comprador(a)</div></div>
<div class="ass" style="margin-top:44px"><div>Testemunha 1</div><div>Testemunha 2</div></div>
<p class="nota">Modelo gerado pela ArranqueIA. Revise as cláusulas com o advogado da loja antes de usar.</p>
</body></html>`;
}

/** Termo de avaliação/compra do usado, com a assinatura do cliente. */
export function termoAvaliacao(a: any, lojaNome: string) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Avaliação ${a.id}</title>
<style>@page{size:A4;margin:16mm}body{font:13px/1.5 Arial,sans-serif;color:#111;max-width:760px;margin:24px auto;padding:0 16px}h1{font-size:18px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccc;padding:6px 8px;text-align:left}th{background:#f4f4f4;font-size:11px;text-transform:uppercase}
.print{position:fixed;right:16px;top:16px;padding:8px 14px;border:0;border-radius:6px;background:#111;color:#fff;cursor:pointer}@media print{.print{display:none}}</style></head><body>
<button class="print" onclick="print()">Imprimir</button><h1>Termo de avaliação de veículo · ${esc(lojaNome)}</h1>
<p>Avaliação nº ${a.id} · ${new Date(a.created_at).toLocaleDateString("pt-BR")}</p>
<table><tr><th>Cliente</th><td>${esc(a.cliente_nome)} ${a.cliente_telefone ? `· ${esc(a.cliente_telefone)}` : ""}</td></tr><tr><th>Veículo</th><td>${esc([a.marca, a.modelo, a.versao, a.ano_modelo].filter(Boolean).join(" "))}</td></tr>
<tr><th>Placa / km</th><td>${esc(a.placa ?? "")} · ${a.km != null ? `${Number(a.km).toLocaleString("pt-BR")} km` : ""}</td></tr><tr><th>Valor ofertado</th><td><b>${brl(a.valor_ofertado ?? a.valor_sugerido)}</b></td></tr></table>
<h2 style="font-size:14px;margin-top:18px">Vistoria</h2><table><tr><th>Item</th><th>Situação</th></tr>${Object.entries(a.checklist)
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v === "ok" ? "OK" : v === "atencao" ? "Atenção" : v === "ruim" ? "Ruim" : "Não se aplica"}</td></tr>`)
    .join("")}</table>
${a.observacoes ? `<p><b>Observações:</b> ${esc(a.observacoes)}</p>` : ""}
<p style="margin-top:20px">Declaro que as informações sobre o veículo são verdadeiras e que concordo com o valor ofertado acima, válido por 3 dias, sujeito à verificação de documentos e débitos.</p>
${a.assinatura ? `<img src="${a.assinatura}" alt="Assinatura do cliente" style="height:90px;display:block;margin-top:24px"><p style="border-top:1px solid #111;width:320px;margin:0;padding-top:4px">${esc(a.cliente_nome)} · assinado em ${new Date(a.assinado_em).toLocaleString("pt-BR")}</p>` : `<p style="border-top:1px solid #111;width:320px;margin-top:70px;padding-top:4px">${esc(a.cliente_nome ?? "Cliente")}</p>`}
</body></html>`;
}
