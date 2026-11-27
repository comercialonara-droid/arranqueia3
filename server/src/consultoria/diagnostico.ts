/**
 * Diagnóstico da loja: o raio-x que abre a consultoria.
 * Cinco frentes do método (atendimento, vendas, operação, marketing e gestão), cada uma com
 * perguntas de sim / em parte / não. A nota de cada frente vai de 0 a 100.
 * Cada pergunta traz a ação recomendada quando a resposta não é "sim": é dela que sai o plano de ação.
 */

export type Frente = "atendimento" | "vendas" | "operacao" | "marketing" | "gestao";
export type Resposta = "sim" | "parcial" | "nao";

export interface Pergunta {
  id: string;
  texto: string;
  acao: string;
}

export interface FrenteDef {
  id: Frente;
  nome: string;
  resumo: string;
  perguntas: Pergunta[];
}

export const FRENTES: FrenteDef[] = [
  {
    id: "atendimento",
    nome: "Atendimento",
    resumo: "Da primeira mensagem até a visita",
    perguntas: [
      { id: "at_resposta", texto: "O cliente recebe a primeira resposta no WhatsApp em menos de 5 minutos no horário da loja", acao: "Garantir primeira resposta em até 5 minutos (ligar a IA de atendimento ou definir plantão no WhatsApp)" },
      { id: "at_fora", texto: "A loja responde à noite e no fim de semana", acao: "Cobrir noite e fim de semana com a IA de atendimento e um plantonista para os leads quentes" },
      { id: "at_roteiro", texto: "Existe um roteiro com as perguntas que qualificam o cliente (pagamento, entrada, troca)", acao: "Escrever o roteiro de qualificação e treinar o time para usar em toda conversa" },
      { id: "at_midia", texto: "O cliente recebe fotos e vídeo do carro já na primeira conversa", acao: "Montar a pasta de fotos e vídeo de cada carro do estoque para envio imediato" },
      { id: "at_registro", texto: "Todo lead fica registrado com a origem (anúncio, Instagram, indicação)", acao: "Registrar todo lead com a origem no painel, para saber de onde vem cada venda" },
      { id: "at_followup", texto: "Quem parou de responder recebe follow-up com data marcada", acao: "Criar a rotina de follow-up: 1, 3 e 7 dias depois do último contato" },
    ],
  },
  {
    id: "vendas",
    nome: "Vendas",
    resumo: "Time, metas e fechamento",
    perguntas: [
      { id: "vd_meta", texto: "Cada vendedor tem meta mensal e acompanha o resultado toda semana", acao: "Definir meta individual por vendedor e acompanhar na reunião semanal" },
      { id: "vd_comissao", texto: "A comissão ou premiação está ligada ao resultado (venda, margem, financiamento)", acao: "Revisar o modelo de comissão para premiar margem e financiamento, não só volume" },
      { id: "vd_treino", texto: "O time treina abordagem, objeções e fechamento", acao: "Fazer treinamento mensal de objeções e fechamento com casos reais da loja" },
      { id: "vd_simulacao", texto: "A simulação de financiamento sai no mesmo dia", acao: "Padronizar a coleta de dados e mandar a simulação para o banco no mesmo dia" },
      { id: "vd_troca", texto: "A avaliação do usado na troca segue critério (FIPE, laudo, custo de preparação)", acao: "Criar a ficha de avaliação de troca com FIPE, laudo e custo de preparação" },
      { id: "vd_posvenda", texto: "Depois da venda, a loja faz pós-venda e pede indicação", acao: "Implantar o pós-venda: contato em 7 e 30 dias e pedido de indicação" },
    ],
  },
  {
    id: "operacao",
    nome: "Operação",
    resumo: "Estoque, pátio e rotina",
    perguntas: [
      { id: "op_preparo", texto: "O carro que entra fica pronto para anunciar (preparação e fotos) em poucos dias", acao: "Definir prazo e responsável para preparação, fotos e anúncio de cada carro que entra" },
      { id: "op_giro", texto: "A loja controla quantos dias cada carro está parado no estoque", acao: "Controlar dias de estoque por carro e agir nos parados há mais de 45 dias" },
      { id: "op_custo", texto: "Sabe o custo total de cada carro (compra, preparação, documentação)", acao: "Registrar o custo completo de cada carro para saber a margem real" },
      { id: "op_horario", texto: "O horário de funcionamento cobre os picos de procura (noite e sábado)", acao: "Ajustar o horário e a escala do time aos picos de procura da loja" },
      { id: "op_patio", texto: "Pátio e vitrine organizados, carros limpos e com preço à vista", acao: "Criar o checklist diário de pátio: limpeza, organização e etiqueta de preço" },
      { id: "op_doc", texto: "Documentação e transferência têm prazo e responsável", acao: "Definir responsável e prazo para documentação e transferência" },
    ],
  },
  {
    id: "marketing",
    nome: "Marketing",
    resumo: "Atração e marca",
    perguntas: [
      { id: "mk_insta", texto: "O Instagram tem postagem frequente e mostra o estoque atualizado", acao: "Montar o calendário de postagens com estoque, bastidores e entregas" },
      { id: "mk_fotos", texto: "Todos os carros têm fotos e vídeo no mesmo padrão", acao: "Padronizar fotos e vídeo de todos os carros (ângulos, luz, fundo)" },
      { id: "mk_anuncio", texto: "Existe verba mensal definida para anúncios pagos", acao: "Definir a verba mensal de anúncios a partir da meta de vendas" },
      { id: "mk_custo", texto: "A loja sabe quanto custa cada lead e cada venda vinda de anúncio", acao: "Medir custo por lead e por venda de cada campanha no painel" },
      { id: "mk_portais", texto: "O estoque está atualizado nos portais e marketplaces", acao: "Atualizar o estoque nos portais toda semana, com o mesmo padrão de fotos" },
      { id: "mk_posicao", texto: "A loja tem um motivo claro para o cliente comprar dela", acao: "Definir o posicionamento da loja e usar em anúncios, perfil e atendimento" },
    ],
  },
  {
    id: "gestao",
    nome: "Gestão",
    resumo: "Números e decisões",
    perguntas: [
      { id: "gs_numeros", texto: "Os números da semana são acompanhados (leads, visitas, vendas)", acao: "Montar o quadro semanal de números e revisar com o time" },
      { id: "gs_margem", texto: "A loja sabe a margem média por carro vendido", acao: "Calcular a margem média por venda e acompanhar mês a mês" },
      { id: "gs_reuniao", texto: "Há reunião semanal com o time", acao: "Fazer reunião semanal de 30 minutos com números, metas e prioridades" },
      { id: "gs_processos", texto: "Os processos estão escritos (quem faz o quê)", acao: "Escrever os processos principais: atendimento, venda, preparação e pós-venda" },
      { id: "gs_caixa", texto: "Fluxo de caixa e capital de giro são planejados", acao: "Planejar fluxo de caixa e capital de giro para compra de estoque" },
      { id: "gs_metas", texto: "Existem metas de crescimento para o ano", acao: "Definir as metas do ano: vendas por mês, margem e tamanho do estoque" },
    ],
  },
];

const PESO: Record<Resposta, number> = { sim: 2, parcial: 1, nao: 0 };

export interface Notas {
  geral: number | null;
  frentes: Record<Frente, number | null>;
  respondidas: number;
  total: number;
}

export function calcularNotas(respostas: Record<string, Resposta>): Notas {
  const frentes = {} as Record<Frente, number | null>;
  let respondidas = 0;
  let total = 0;
  const notas: number[] = [];
  for (const f of FRENTES) {
    let soma = 0;
    let n = 0;
    for (const p of f.perguntas) {
      total++;
      const r = respostas[p.id];
      if (r && r in PESO) {
        soma += PESO[r];
        n++;
        respondidas++;
      }
    }
    frentes[f.id] = n ? Math.round((soma / (n * 2)) * 100) : null;
    if (n) notas.push(frentes[f.id]!);
  }
  const geral = notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length) : null;
  return { geral, frentes, respondidas, total };
}

/** Ações sugeridas a partir das respostas: "não" vira prioridade alta, "em parte" vira média. */
export function acoesSugeridas(respostas: Record<string, Resposta>) {
  const out: { pergunta_id: string; frente: Frente; titulo: string; prioridade: "alta" | "media" }[] = [];
  for (const f of FRENTES)
    for (const p of f.perguntas) {
      const r = respostas[p.id];
      if (r === "nao") out.push({ pergunta_id: p.id, frente: f.id, titulo: p.acao, prioridade: "alta" });
      else if (r === "parcial") out.push({ pergunta_id: p.id, frente: f.id, titulo: p.acao, prioridade: "media" });
    }
  return out.sort((a, b) => (a.prioridade === b.prioridade ? 0 : a.prioridade === "alta" ? -1 : 1));
}

export const FRENTE_IDS = FRENTES.map((f) => f.id) as Frente[];
