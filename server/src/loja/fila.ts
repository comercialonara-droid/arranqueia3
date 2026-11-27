import { db } from "./schema.js";
import { getConfig } from "./config.js";
import { config } from "../config.js";
import { contacts, events, stores, users } from "../db/repos.js";
import { publish } from "../util/bus.js";
import { log } from "../util/log.js";
import { wa } from "../whatsapp/client.js";
import type { User } from "../types.js";

export type FilaStatus = "disponivel" | "pausa" | "fora";
export type AtribuicaoStatus = "aguardando" | "aceito" | "repassado" | "sem_vendedor" | "encerrado";

export interface Atribuicao {
  id: number;
  store_id: number;
  contact_id: number;
  user_id: number | null;
  origem: string;
  motivo: string | null;
  resumo: string | null;
  status: AtribuicaoStatus;
  tentativa: number;
  criado_em: string;
  prazo_em: string | null;
  aceito_em: string | null;
  encerrado_em: string | null;
}

const now = () => new Date().toISOString();
const plusMin = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

export const fila = {
  /** Vendedores da loja com a posição na fila (quem está disponível há mais tempo sem lead vem primeiro). */
  quadro(storeId: number) {
    const sellers = users.sellers(storeId).filter((u) => u.ativo);
    const rows = db.prepare("SELECT * FROM fila_vendedores WHERE store_id = ?").all(storeId) as any[];
    const by = new Map(rows.map((r) => [r.user_id, r]));
    const hoje = new Date().toISOString().slice(0, 10);
    const stats = db
      .prepare(
        `SELECT user_id,
          COUNT(*) AS recebidos,
          SUM(CASE WHEN status IN ('aceito','encerrado') AND aceito_em IS NOT NULL THEN 1 ELSE 0 END) AS aceitos,
          SUM(CASE WHEN status = 'repassado' THEN 1 ELSE 0 END) AS perdidos,
          AVG(CASE WHEN aceito_em IS NOT NULL THEN (julianday(aceito_em) - julianday(criado_em)) * 1440 END) AS tempo_medio_min
         FROM fila_atribuicoes WHERE store_id = ? AND substr(criado_em,1,10) = ? GROUP BY user_id`,
      )
      .all(storeId, hoje) as any[];
    const st = new Map(stats.map((s) => [s.user_id, s]));
    const lista = sellers.map((u) => {
      const r = by.get(u.id);
      const s = st.get(u.id);
      return {
        user_id: u.id,
        nome: u.nome,
        role: u.role,
        whatsapp: u.whatsapp,
        status: (r?.status ?? "fora") as FilaStatus,
        vez_desde: r?.vez_desde ?? null,
        status_desde: r?.status_desde ?? null,
        hoje: {
          recebidos: Number(s?.recebidos ?? 0),
          aceitos: Number(s?.aceitos ?? 0),
          perdidos: Number(s?.perdidos ?? 0),
          tempo_medio_min: s?.tempo_medio_min != null ? Math.round(Number(s.tempo_medio_min) * 10) / 10 : null,
        },
        posicao: null as number | null,
      };
    });
    const disponiveis = lista.filter((l) => l.status === "disponivel").sort((a, b) => (a.vez_desde ?? "").localeCompare(b.vez_desde ?? ""));
    disponiveis.forEach((l, i) => (l.posicao = i + 1));
    const ordem = { disponivel: 0, pausa: 1, fora: 2 } as const;
    return lista.sort((a, b) => ordem[a.status] - ordem[b.status] || (a.posicao ?? 99) - (b.posicao ?? 99) || a.nome.localeCompare(b.nome));
  },

  setStatus(storeId: number, userId: number, status: FilaStatus) {
    const cur = db.prepare("SELECT * FROM fila_vendedores WHERE store_id = ? AND user_id = ?").get(storeId, userId) as any;
    // entrar na fila (ou voltar de fora) = vai para o fim; voltar da pausa mantém o lugar
    const voltaDaPausa = cur?.status === "pausa" && status === "disponivel";
    const vez = status === "disponivel" && !voltaDaPausa ? now() : cur?.vez_desde ?? now();
    db.prepare(
      `INSERT INTO fila_vendedores (store_id, user_id, status, vez_desde, status_desde) VALUES (?,?,?,?,?)
       ON CONFLICT(store_id, user_id) DO UPDATE SET status = excluded.status, vez_desde = excluded.vez_desde, status_desde = excluded.status_desde`,
    ).run(storeId, userId, status, vez, now());
    events.add(storeId, null, "fila_status", { user_id: userId, status }, userId);
    publish({ type: "fila", storeId });
    if (status === "disponivel") void fila.distribuirPendentes(storeId);
  },

  /** Manda para o fim da fila (depois de receber um lead ou de perder o prazo). */
  paraOFim(storeId: number, userId: number) {
    db.prepare("UPDATE fila_vendedores SET vez_desde = ? WHERE store_id = ? AND user_id = ?").run(now(), storeId, userId);
  },

  /** Ordena a fila manualmente (gerente): a lista vira a nova ordem dos disponíveis. */
  reordenar(storeId: number, userIds: number[]) {
    const base = Date.now() - userIds.length * 1000;
    userIds.forEach((id, i) =>
      db.prepare("UPDATE fila_vendedores SET vez_desde = ? WHERE store_id = ? AND user_id = ?").run(new Date(base + i * 1000).toISOString(), storeId, id),
    );
    publish({ type: "fila", storeId });
  },

  proximo(storeId: number, excluir: number[] = []): User | null {
    const rows = db
      .prepare("SELECT f.user_id FROM fila_vendedores f JOIN users u ON u.id = f.user_id WHERE f.store_id = ? AND f.status = 'disponivel' AND u.ativo = 1 ORDER BY f.vez_desde ASC")
      .all(storeId) as { user_id: number }[];
    const r = rows.find((x) => !excluir.includes(x.user_id));
    return r ? users.get(r.user_id) : null;
  },

  get(id: number): Atribuicao | null {
    return (db.prepare("SELECT * FROM fila_atribuicoes WHERE id = ?").get(id) as unknown as Atribuicao | undefined) ?? null;
  },
  abertaDoContato(contactId: number): Atribuicao | null {
    return (
      (db.prepare("SELECT * FROM fila_atribuicoes WHERE contact_id = ? AND status IN ('aguardando','sem_vendedor') ORDER BY id DESC LIMIT 1").get(contactId) as
        | Atribuicao
        | undefined) ?? null
    );
  },
  pendentes(storeId: number, userId?: number) {
    const rows = db
      .prepare(
        `SELECT a.*, c.nome, c.nome_perfil, c.wa_id, c.channel, c.origem AS contato_origem, u.nome AS vendedor,
            l.temperatura, l.interesse_texto, l.forma_pagamento
         FROM fila_atribuicoes a JOIN contacts c ON c.id = a.contact_id LEFT JOIN users u ON u.id = a.user_id LEFT JOIN leads l ON l.contact_id = a.contact_id
         WHERE a.store_id = ? AND a.status IN ('aguardando','sem_vendedor') ${userId ? "AND a.user_id = ?" : ""}
         ORDER BY a.criado_em ASC`,
      )
      .all(...(userId ? [storeId, userId] : [storeId])) as any[];
    return rows;
  },
  historico(storeId: number, limit = 40) {
    return db
      .prepare(
        `SELECT a.*, c.nome, c.nome_perfil, c.wa_id, u.nome AS vendedor FROM fila_atribuicoes a JOIN contacts c ON c.id = a.contact_id LEFT JOIN users u ON u.id = a.user_id
         WHERE a.store_id = ? ORDER BY a.id DESC LIMIT ?`,
      )
      .all(storeId, limit) as any[];
  },

  /**
   * Entrega o lead ao vendedor da vez. Usado pela IA (depois de qualificar), pelo site e pelo gerente.
   * Se o cliente já tem vendedor que assumiu antes (carteira), volta para ele.
   */
  atribuir(storeId: number, contactId: number, origem: string, motivo: string | null, resumo: string | null, opts: { userId?: number; excluir?: number[]; tentativa?: number } = {}) {
    const cfg = getConfig(storeId, "fila");
    const aberta = fila.abertaDoContato(contactId);
    if (aberta && aberta.status === "aguardando" && !opts.userId) return { atribuicao: aberta, vendedor: aberta.user_id ? users.get(aberta.user_id) : null, nova: false };

    const contact = contacts.get(contactId);
    let seller: User | null = null;
    if (opts.userId) seller = users.get(opts.userId);
    else if (contact?.seller_id) {
      const dono = users.get(contact.seller_id);
      const aceitouAntes = db.prepare("SELECT 1 FROM fila_atribuicoes WHERE contact_id = ? AND user_id = ? AND aceito_em IS NOT NULL LIMIT 1").get(contactId, contact.seller_id);
      if (dono?.ativo && aceitouAntes) seller = dono;
    }
    if (!seller) seller = fila.proximo(storeId, opts.excluir ?? []);
    if (!seller) {
      // ninguém disponível: rodízio de quem recebe leads (comportamento antigo), senão fica esperando
      const rod = users.nextInRotation(storeId);
      if (rod && !(opts.excluir ?? []).includes(rod.id)) seller = rod;
    }
    if (aberta) db.prepare("UPDATE fila_atribuicoes SET status = 'encerrado', encerrado_em = ? WHERE id = ?").run(now(), aberta.id);

    const status: AtribuicaoStatus = seller ? "aguardando" : "sem_vendedor";
    const r = db
      .prepare("INSERT INTO fila_atribuicoes (store_id, contact_id, user_id, origem, motivo, resumo, status, tentativa, prazo_em) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(storeId, contactId, seller?.id ?? null, origem, motivo, resumo, status, opts.tentativa ?? 1, seller && cfg.ativa ? plusMin(cfg.prazo_aceite_min) : null);
    const id = Number(r.lastInsertRowid);
    if (seller) {
      users.incrementLeads(seller.id);
      fila.paraOFim(storeId, seller.id);
      contacts.update(contactId, { seller_id: seller.id });
      events.add(storeId, contactId, "lead_atribuido", { seller_id: seller.id, nome: seller.nome, origem, fila: id });
    } else events.add(storeId, contactId, "fila_sem_vendedor", { origem });
    publish({ type: "fila", storeId });
    publish({ type: "contact", contactId });
    return { atribuicao: fila.get(id)!, vendedor: seller, nova: true };
  },

  aceitar(id: number, userId: number) {
    const a = fila.get(id);
    if (!a) return null;
    if (a.status === "aceito") return a;
    if (a.status !== "aguardando" && a.status !== "sem_vendedor") return null;
    db.prepare("UPDATE fila_atribuicoes SET status = 'aceito', user_id = ?, aceito_em = ? WHERE id = ?").run(userId, now(), id);
    contacts.update(a.contact_id, { seller_id: userId });
    events.add(a.store_id, a.contact_id, "lead_aceito", { fila: id }, userId);
    publish({ type: "fila", storeId: a.store_id });
    publish({ type: "contact", contactId: a.contact_id });
    return fila.get(id);
  },

  /** O vendedor respondeu o cliente pelo painel: conta como aceite. */
  aceitarPorResposta(contactId: number, userId: number) {
    const a = fila.abertaDoContato(contactId);
    if (a && (a.user_id === userId || a.status === "sem_vendedor")) fila.aceitar(a.id, userId);
  },

  /** Repassa para o próximo da fila (prazo vencido ou gerente mandou). */
  repassar(id: number, motivo: "prazo" | "gerente" | "vendedor") {
    const a = fila.get(id);
    if (!a || a.status !== "aguardando") return null;
    const cfg = getConfig(a.store_id, "fila");
    db.prepare("UPDATE fila_atribuicoes SET status = 'repassado', encerrado_em = ? WHERE id = ?").run(now(), id);
    const tentados = (db.prepare("SELECT DISTINCT user_id FROM fila_atribuicoes WHERE contact_id = ? AND user_id IS NOT NULL AND status = 'repassado' AND id >= ?").all(a.contact_id, firstOfChain(a)) as any[]).map(
      (r) => r.user_id,
    );
    events.add(a.store_id, a.contact_id, "lead_repassado", { de: a.user_id, motivo });
    if (a.user_id && motivo === "prazo" && cfg.penalizar_quem_perde) fila.paraOFim(a.store_id, a.user_id);
    if (a.tentativa >= cfg.max_repasses) {
      // passou do limite: vai para o dono/gerente
      const gerente = users.forStore(a.store_id).find((u) => u.role === "dono" && u.ativo);
      return fila.atribuir(a.store_id, a.contact_id, "repasse", a.motivo, a.resumo, { userId: gerente?.id, tentativa: a.tentativa + 1 });
    }
    // o contato fica sem dono até o próximo assumir
    contacts.update(a.contact_id, { seller_id: null });
    return fila.atribuir(a.store_id, a.contact_id, "repasse", a.motivo, a.resumo, { excluir: tentados, tentativa: a.tentativa + 1 });
  },

  async distribuirPendentes(storeId: number) {
    const sem = db.prepare("SELECT id FROM fila_atribuicoes WHERE store_id = ? AND status = 'sem_vendedor' ORDER BY id").all(storeId) as { id: number }[];
    for (const { id } of sem) {
      const a = fila.get(id)!;
      const res = fila.atribuir(storeId, a.contact_id, a.origem, a.motivo, a.resumo, { tentativa: a.tentativa });
      if (res.vendedor) await avisarVendedor(res.atribuicao, res.vendedor);
      else break;
    }
  },

  resumo(storeId: number) {
    const hoje = new Date().toISOString().slice(0, 10);
    const r = db
      .prepare(
        `SELECT COUNT(*) AS total,
          SUM(CASE WHEN aceito_em IS NOT NULL THEN 1 ELSE 0 END) AS aceitos,
          SUM(CASE WHEN status = 'repassado' THEN 1 ELSE 0 END) AS repassados,
          AVG(CASE WHEN aceito_em IS NOT NULL THEN (julianday(aceito_em) - julianday(criado_em)) * 1440 END) AS tempo_medio_min
         FROM fila_atribuicoes WHERE store_id = ? AND substr(criado_em,1,10) = ?`,
      )
      .get(storeId, hoje) as any;
    return {
      hoje: Number(r.total ?? 0),
      aceitos: Number(r.aceitos ?? 0),
      repassados: Number(r.repassados ?? 0),
      tempo_medio_min: r.tempo_medio_min != null ? Math.round(Number(r.tempo_medio_min) * 10) / 10 : null,
      aguardando: (db.prepare("SELECT COUNT(*) AS n FROM fila_atribuicoes WHERE store_id = ? AND status IN ('aguardando','sem_vendedor')").get(storeId) as any).n,
    };
  },
};

function firstOfChain(a: Atribuicao): number {
  // primeira atribuição desta rodada (depois do último aceite/encerramento)
  const r = db
    .prepare("SELECT MAX(id) AS id FROM fila_atribuicoes WHERE contact_id = ? AND id < ? AND status IN ('aceito','encerrado')")
    .get(a.contact_id, a.id) as { id: number | null };
  return (r.id ?? 0) + 1;
}

/** Avisa o vendedor da vez pelo WhatsApp, com o link para assumir. */
export async function avisarVendedor(a: Atribuicao, seller: User, texto?: string) {
  const creds = stores.creds(a.store_id);
  if (!seller.whatsapp || !creds) return false;
  const c = contacts.get(a.contact_id);
  const cfg = getConfig(a.store_id, "fila");
  const linhas = texto ?? [
    `🔔 *Lead da fila para você*${a.tentativa > 1 ? " (repassado)" : ""}`,
    `${c?.nome || c?.nome_perfil || "Cliente"} · +${c?.wa_id}`,
    a.resumo ? `Resumo: ${a.resumo}` : null,
    cfg.ativa ? `Você tem ${cfg.prazo_aceite_min} min para assumir. Depois passa para o próximo da fila.` : null,
    `Assumir: ${config.publicUrl}/painel/fila?assumir=${a.id}`,
  ]
    .filter(Boolean)
    .join("\n");
  try {
    await wa.text(creds, seller.whatsapp, linhas);
    return true;
  } catch (e) {
    log.warn("não consegui avisar o vendedor da fila", { seller: seller.id, err: (e as Error).message });
    return false;
  }
}

/** Roda a cada 30 s: repassa quem deixou o prazo passar. */
export async function filaTick() {
  const vencidas = db
    .prepare("SELECT * FROM fila_atribuicoes WHERE status = 'aguardando' AND prazo_em IS NOT NULL AND prazo_em < ?")
    .all(now()) as unknown as Atribuicao[];
  for (const a of vencidas) {
    const cfg = getConfig(a.store_id, "fila");
    if (!cfg.ativa || !cfg.repassar_automatico) continue;
    const res = fila.repassar(a.id, "prazo");
    if (res?.vendedor && res.nova) await avisarVendedor(res.atribuicao, res.vendedor);
  }
}
