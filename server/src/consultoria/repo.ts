import { db, nowIso, parseJson } from "../db/index.js";
import { calcularNotas, type Frente, type Resposta } from "./diagnostico.js";

db.exec(`
CREATE TABLE IF NOT EXISTS consult_diagnosticos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL,
  respostas TEXT NOT NULL DEFAULT '{}',
  observacoes TEXT NOT NULL DEFAULT '{}',
  resumo TEXT,
  nota INTEGER,
  notas TEXT NOT NULL DEFAULT '{}',
  criado_por TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_diag_store ON consult_diagnosticos(store_id, created_at);
CREATE TABLE IF NOT EXISTS consult_acoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  diagnostico_id INTEGER REFERENCES consult_diagnosticos(id) ON DELETE SET NULL,
  pergunta_id TEXT,
  frente TEXT NOT NULL,
  titulo TEXT NOT NULL,
  detalhe TEXT,
  responsavel TEXT,
  prazo TEXT,
  prioridade TEXT NOT NULL DEFAULT 'media',
  status TEXT NOT NULL DEFAULT 'a_fazer',
  concluida_em TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_acoes_store ON consult_acoes(store_id, status);
CREATE TABLE IF NOT EXISTS consult_encontros (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'online',
  titulo TEXT NOT NULL,
  consultor TEXT,
  participantes TEXT,
  resumo TEXT,
  proximos_passos TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_encontros_store ON consult_encontros(store_id, data);
`);

export type AcaoStatus = "a_fazer" | "fazendo" | "feito";
export const ACAO_STATUS: AcaoStatus[] = ["a_fazer", "fazendo", "feito"];
export const ENCONTRO_TIPOS = ["visita", "online", "treinamento", "revisao"] as const;

export interface Diagnostico {
  id: number;
  store_id: number;
  titulo: string;
  respostas: Record<string, Resposta>;
  observacoes: Partial<Record<Frente, string>>;
  resumo: string | null;
  nota: number | null;
  notas: ReturnType<typeof calcularNotas>;
  criado_por: string | null;
  created_at: string;
  updated_at: string;
}

const rowDiag = (r: any): Diagnostico => ({
  ...r,
  respostas: parseJson(r.respostas, {}),
  observacoes: parseJson(r.observacoes, {}),
  notas: parseJson(r.notas, calcularNotas({})),
});

export const diagnosticos = {
  list(storeId: number): Diagnostico[] {
    return (db.prepare("SELECT * FROM consult_diagnosticos WHERE store_id = ? ORDER BY created_at DESC").all(storeId) as any[]).map(rowDiag);
  },
  get(storeId: number, id: number): Diagnostico | null {
    const r = db.prepare("SELECT * FROM consult_diagnosticos WHERE store_id = ? AND id = ?").get(storeId, id);
    return r ? rowDiag(r) : null;
  },
  create(storeId: number, titulo: string, autor: string, base?: Diagnostico | null): Diagnostico {
    const respostas = base?.respostas ?? {};
    const notas = calcularNotas(respostas);
    const r = db
      .prepare("INSERT INTO consult_diagnosticos (store_id, titulo, respostas, observacoes, nota, notas, criado_por) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *")
      .get(storeId, titulo, JSON.stringify(respostas), JSON.stringify(base?.observacoes ?? {}), notas.geral, JSON.stringify(notas), autor);
    return rowDiag(r);
  },
  save(storeId: number, id: number, patch: { titulo?: string; respostas?: Record<string, Resposta>; observacoes?: Record<string, string>; resumo?: string | null }): Diagnostico | null {
    const cur = this.get(storeId, id);
    if (!cur) return null;
    const respostas = patch.respostas ?? cur.respostas;
    const notas = calcularNotas(respostas);
    db.prepare("UPDATE consult_diagnosticos SET titulo = ?, respostas = ?, observacoes = ?, resumo = ?, nota = ?, notas = ?, updated_at = ? WHERE id = ? AND store_id = ?").run(
      patch.titulo ?? cur.titulo,
      JSON.stringify(respostas),
      JSON.stringify(patch.observacoes ?? cur.observacoes),
      patch.resumo === undefined ? cur.resumo : patch.resumo,
      notas.geral,
      JSON.stringify(notas),
      nowIso(),
      id,
      storeId,
    );
    return this.get(storeId, id);
  },
  remove(storeId: number, id: number) {
    db.prepare("DELETE FROM consult_diagnosticos WHERE store_id = ? AND id = ?").run(storeId, id);
  },
};

export interface Acao {
  id: number;
  store_id: number;
  diagnostico_id: number | null;
  pergunta_id: string | null;
  frente: Frente;
  titulo: string;
  detalhe: string | null;
  responsavel: string | null;
  prazo: string | null;
  prioridade: "alta" | "media" | "baixa";
  status: AcaoStatus;
  concluida_em: string | null;
  created_at: string;
  updated_at: string;
}

export const acoes = {
  list(storeId: number): Acao[] {
    return db
      .prepare(
        "SELECT * FROM consult_acoes WHERE store_id = ? ORDER BY CASE status WHEN 'fazendo' THEN 0 WHEN 'a_fazer' THEN 1 ELSE 2 END, CASE prioridade WHEN 'alta' THEN 0 WHEN 'media' THEN 1 ELSE 2 END, COALESCE(prazo, '9999'), id",
      )
      .all(storeId) as unknown as Acao[];
  },
  existingQuestions(storeId: number): Set<string> {
    const rows = db.prepare("SELECT pergunta_id FROM consult_acoes WHERE store_id = ? AND pergunta_id IS NOT NULL AND status != 'feito'").all(storeId) as { pergunta_id: string }[];
    return new Set(rows.map((r) => r.pergunta_id));
  },
  create(storeId: number, a: Partial<Acao> & { frente: Frente; titulo: string }): Acao {
    return db
      .prepare(
        "INSERT INTO consult_acoes (store_id, diagnostico_id, pergunta_id, frente, titulo, detalhe, responsavel, prazo, prioridade, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *",
      )
      .get(storeId, a.diagnostico_id ?? null, a.pergunta_id ?? null, a.frente, a.titulo, a.detalhe ?? null, a.responsavel ?? null, a.prazo ?? null, a.prioridade ?? "media", a.status ?? "a_fazer") as unknown as Acao;
  },
  update(storeId: number, id: number, patch: Partial<Pick<Acao, "titulo" | "detalhe" | "responsavel" | "prazo" | "prioridade" | "status" | "frente">>): Acao | null {
    const cur = db.prepare("SELECT * FROM consult_acoes WHERE store_id = ? AND id = ?").get(storeId, id) as unknown as Acao | undefined;
    if (!cur) return null;
    const next = { ...cur, ...patch };
    const concluida = next.status === "feito" ? (cur.status === "feito" ? cur.concluida_em : nowIso()) : null;
    db.prepare("UPDATE consult_acoes SET titulo = ?, detalhe = ?, responsavel = ?, prazo = ?, prioridade = ?, status = ?, frente = ?, concluida_em = ?, updated_at = ? WHERE id = ? AND store_id = ?").run(
      next.titulo,
      next.detalhe,
      next.responsavel,
      next.prazo,
      next.prioridade,
      next.status,
      next.frente,
      concluida,
      nowIso(),
      id,
      storeId,
    );
    return db.prepare("SELECT * FROM consult_acoes WHERE id = ?").get(id) as unknown as Acao;
  },
  remove(storeId: number, id: number) {
    db.prepare("DELETE FROM consult_acoes WHERE store_id = ? AND id = ?").run(storeId, id);
  },
};

export interface Encontro {
  id: number;
  store_id: number;
  data: string;
  tipo: (typeof ENCONTRO_TIPOS)[number];
  titulo: string;
  consultor: string | null;
  participantes: string | null;
  resumo: string | null;
  proximos_passos: string | null;
  created_at: string;
}

export const encontros = {
  list(storeId: number): Encontro[] {
    return db.prepare("SELECT * FROM consult_encontros WHERE store_id = ? ORDER BY data DESC").all(storeId) as unknown as Encontro[];
  },
  create(storeId: number, e: Omit<Encontro, "id" | "store_id" | "created_at">): Encontro {
    return db
      .prepare("INSERT INTO consult_encontros (store_id, data, tipo, titulo, consultor, participantes, resumo, proximos_passos) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *")
      .get(storeId, e.data, e.tipo, e.titulo, e.consultor, e.participantes, e.resumo, e.proximos_passos) as unknown as Encontro;
  },
  update(storeId: number, id: number, e: Partial<Omit<Encontro, "id" | "store_id" | "created_at">>): Encontro | null {
    const cur = db.prepare("SELECT * FROM consult_encontros WHERE store_id = ? AND id = ?").get(storeId, id) as unknown as Encontro | undefined;
    if (!cur) return null;
    const n = { ...cur, ...e };
    db.prepare("UPDATE consult_encontros SET data = ?, tipo = ?, titulo = ?, consultor = ?, participantes = ?, resumo = ?, proximos_passos = ? WHERE id = ?").run(
      n.data,
      n.tipo,
      n.titulo,
      n.consultor,
      n.participantes,
      n.resumo,
      n.proximos_passos,
      id,
    );
    return db.prepare("SELECT * FROM consult_encontros WHERE id = ?").get(id) as unknown as Encontro;
  },
  remove(storeId: number, id: number) {
    db.prepare("DELETE FROM consult_encontros WHERE store_id = ? AND id = ?").run(storeId, id);
  },
};
