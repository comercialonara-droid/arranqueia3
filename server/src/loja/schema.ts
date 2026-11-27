import { db } from "../db/index.js";

/**
 * Gestão da loja (v6): fila de vendedores, vendas, financeiro, notas fiscais, avaliações,
 * site da loja e portais. Tudo separado por loja (store_id), como o resto do sistema.
 */
const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";

db.exec(`
CREATE TABLE IF NOT EXISTS loja_config (
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  chave TEXT NOT NULL,
  valor TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT ${NOW},
  PRIMARY KEY (store_id, chave)
);

-- fila da vez: quem está na loja e em que ordem recebe o próximo lead
CREATE TABLE IF NOT EXISTS fila_vendedores (
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'fora',
  vez_desde TEXT NOT NULL DEFAULT ${NOW},
  status_desde TEXT NOT NULL DEFAULT ${NOW},
  PRIMARY KEY (store_id, user_id)
);

CREATE TABLE IF NOT EXISTS fila_atribuicoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  origem TEXT NOT NULL,
  motivo TEXT,
  resumo TEXT,
  status TEXT NOT NULL DEFAULT 'aguardando',
  tentativa INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL DEFAULT ${NOW},
  prazo_em TEXT,
  aceito_em TEXT,
  encerrado_em TEXT
);
CREATE INDEX IF NOT EXISTS idx_fila_atr ON fila_atribuicoes(store_id, status);
CREATE INDEX IF NOT EXISTS idx_fila_atr_contact ON fila_atribuicoes(contact_id);

CREATE TABLE IF NOT EXISTS veiculo_custos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  vehicle_id TEXT NOT NULL,
  tipo TEXT NOT NULL,
  descricao TEXT,
  valor REAL NOT NULL,
  data TEXT NOT NULL,
  lancamento_id INTEGER,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_custos_vehicle ON veiculo_custos(store_id, vehicle_id);

CREATE TABLE IF NOT EXISTS vendas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  vehicle_id TEXT NOT NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  vendedor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  data TEXT NOT NULL,
  valor_venda REAL NOT NULL,
  forma_pagamento TEXT NOT NULL,
  entrada REAL,
  valor_financiado REAL,
  banco TEXT,
  troca TEXT,
  comissao REAL,
  cliente TEXT NOT NULL DEFAULT '{}',
  cliente_doc_enc TEXT,
  observacoes TEXT,
  status TEXT NOT NULL DEFAULT 'ativa',
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_vendas_store ON vendas(store_id, data);

CREATE TABLE IF NOT EXISTS lancamentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  categoria TEXT NOT NULL,
  descricao TEXT NOT NULL,
  valor REAL NOT NULL,
  vencimento TEXT NOT NULL,
  pago_em TEXT,
  conta TEXT,
  vehicle_id TEXT,
  venda_id INTEGER,
  fitid TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_lanc_store ON lancamentos(store_id, vencimento);

CREATE TABLE IF NOT EXISTS notas_fiscais (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  ref TEXT NOT NULL UNIQUE,
  vehicle_id TEXT,
  venda_id INTEGER,
  avaliacao_id INTEGER,
  destinatario TEXT,
  valor REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'processando',
  ambiente TEXT NOT NULL,
  demo INTEGER NOT NULL DEFAULT 0,
  numero TEXT,
  serie TEXT,
  chave TEXT,
  danfe_url TEXT,
  xml_url TEXT,
  mensagem TEXT,
  payload TEXT NOT NULL,
  retorno TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW},
  updated_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_nf_store ON notas_fiscais(store_id, created_at);

CREATE TABLE IF NOT EXISTS avaliacoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  avaliador_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  cliente_nome TEXT,
  cliente_telefone TEXT,
  placa TEXT,
  marca TEXT NOT NULL,
  modelo TEXT NOT NULL,
  versao TEXT,
  ano_fab INTEGER,
  ano_modelo INTEGER,
  km INTEGER,
  cor TEXT,
  combustivel TEXT,
  checklist TEXT NOT NULL DEFAULT '{}',
  fotos TEXT NOT NULL DEFAULT '[]',
  fipe REAL,
  fipe_codigo TEXT,
  media_anuncios REAL,
  custos TEXT NOT NULL DEFAULT '[]',
  margem REAL,
  valor_sugerido REAL,
  valor_ofertado REAL,
  assinatura TEXT,
  assinado_em TEXT,
  status TEXT NOT NULL DEFAULT 'rascunho',
  observacoes TEXT,
  vehicle_id TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW},
  updated_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_aval_store ON avaliacoes(store_id, created_at);
`);

// colunas novas no veículo (documentos e controle de estoque)
const cols = new Set((db.prepare("PRAGMA table_info(vehicles)").all() as { name: string }[]).map((c) => c.name));
for (const [col, def] of [
  ["placa", "TEXT"],
  ["chassi", "TEXT"],
  ["renavam", "TEXT"],
  ["entrada_em", "TEXT"],
  ["anunciar_portais", "INTEGER NOT NULL DEFAULT 1"],
  ["vendido_em", "TEXT"],
] as const) {
  if (!cols.has(col)) db.exec(`ALTER TABLE vehicles ADD COLUMN ${col} ${def}`);
}
db.exec("UPDATE vehicles SET entrada_em = substr(created_at,1,10) WHERE entrada_em IS NULL");

// contatos que chegam pelo site da loja
const ccols = new Set((db.prepare("PRAGMA table_info(contacts)").all() as { name: string }[]).map((c) => c.name));
if (!ccols.has("email")) db.exec("ALTER TABLE contacts ADD COLUMN email TEXT");

export { db };
