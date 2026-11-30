-- Portail H1Y — schéma initial (MVP)
-- Montants en cents (INTEGER) pour éviter les erreurs d'arrondi.
-- Attribution : part de Julien en % (0–100) ; la part de Manon = 100 − part de Julien.
--   100 = Julien, 0 = Manon, 50 = commun 50/50, autre valeur = % personnalisé.

PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id          INTEGER PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE CHECK (code IN ('julien', 'manon')),
  name        TEXT NOT NULL,
  email       TEXT UNIQUE,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO users (code, name) VALUES ('julien', 'Julien'), ('manon', 'Manon');

CREATE TABLE clients (
  id               INTEGER PRIMARY KEY,
  company          TEXT NOT NULL,
  contact_name     TEXT,
  email            TEXT,
  phone            TEXT,
  billing_address  TEXT,
  language         TEXT NOT NULL DEFAULT 'fr' CHECK (language IN ('fr', 'en')),
  notes            TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE projects (
  id           INTEGER PRIMARY KEY,
  client_id    INTEGER NOT NULL REFERENCES clients(id),
  name         TEXT NOT NULL,
  owner_id     INTEGER REFERENCES users(id),
  status       TEXT NOT NULL DEFAULT 'prospect'
               CHECK (status IN ('prospect', 'en_cours', 'livre', 'perdu')),
  notion_url   TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_projects_client ON projects(client_id);

-- Pigistes. Le NAS n'est jamais stocké ici.
CREATE TABLE collaborators (
  id               INTEGER PRIMARY KEY,
  name             TEXT NOT NULL,
  kind             TEXT NOT NULL DEFAULT 'autonome' CHECK (kind IN ('autonome', 'societe')),
  specialty        TEXT,
  usual_rate       TEXT,
  email            TEXT,
  phone            TEXT,
  postal_address   TEXT,
  business_number  TEXT,
  gst_number       TEXT,
  qst_number       TEXT,
  active           INTEGER NOT NULL DEFAULT 1,
  notes            TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Séquences de numérotation (H1Y-D, H1Y-F, H1Y-NF), jamais réutilisées.
CREATE TABLE counters (
  name   TEXT PRIMARY KEY,
  value  INTEGER NOT NULL
);
INSERT INTO counters (name, value) VALUES ('devis', 0), ('facture', 0), ('note_frais', 0);

-- Devis ET factures clients.
CREATE TABLE documents (
  id                   INTEGER PRIMARY KEY,
  type                 TEXT NOT NULL CHECK (type IN ('devis', 'facture')),
  number               TEXT UNIQUE,                 -- attribué à l'envoi (H1Y-D-0001 / H1Y-F-0001)
  project_id           INTEGER NOT NULL REFERENCES projects(id),
  owner_id             INTEGER REFERENCES users(id),
  status               TEXT NOT NULL DEFAULT 'brouillon',
  issue_date           TEXT,
  valid_until          TEXT,                        -- devis
  due_date             TEXT,                        -- facture
  taxable              INTEGER NOT NULL DEFAULT 1,
  deposit_pct          INTEGER,
  subtotal_cents       INTEGER NOT NULL DEFAULT 0,
  gst_cents            INTEGER NOT NULL DEFAULT 0,  -- TPS 5 %
  qst_cents            INTEGER NOT NULL DEFAULT 0,  -- TVQ 9,975 %
  total_cents          INTEGER NOT NULL DEFAULT 0,
  notes                TEXT,
  terms                TEXT,
  source_quote_id      INTEGER REFERENCES documents(id),
  invoice_mode         TEXT CHECK (invoice_mode IN ('totalite', 'acompte', 'solde', 'partielle')),
  public_token         TEXT UNIQUE,
  accepted_at          TEXT,
  accepted_name        TEXT,
  accepted_ip          TEXT,
  sent_at              TEXT,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (type = 'devis'   AND status IN ('brouillon', 'envoye', 'accepte', 'refuse', 'expire')) OR
    (type = 'facture' AND status IN ('brouillon', 'envoyee', 'partiellement_payee', 'payee', 'annulee'))
  )
);
CREATE INDEX idx_documents_project ON documents(project_id);
CREATE INDEX idx_documents_source ON documents(source_quote_id);

CREATE TABLE document_lines (
  id                INTEGER PRIMARY KEY,
  document_id       INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  position          INTEGER NOT NULL DEFAULT 0,
  description       TEXT NOT NULL,
  quantity          REAL NOT NULL DEFAULT 1,
  unit_price_cents  INTEGER NOT NULL DEFAULT 0,
  amount_cents      INTEGER NOT NULL DEFAULT 0,
  julien_pct        INTEGER NOT NULL DEFAULT 50 CHECK (julien_pct BETWEEN 0 AND 100),
  source_line_id    INTEGER REFERENCES document_lines(id)  -- ligne du devis recopiée dans une facture
);
CREATE INDEX idx_lines_document ON document_lines(document_id);

-- Coûts prévus sur une ligne (ex. pigiste 6 000 $), jamais visibles par le client.
CREATE TABLE planned_costs (
  id               INTEGER PRIMARY KEY,
  line_id          INTEGER NOT NULL REFERENCES document_lines(id) ON DELETE CASCADE,
  collaborator_id  INTEGER REFERENCES collaborators(id),
  amount_cents     INTEGER NOT NULL,
  note             TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE payments (
  id            INTEGER PRIMARY KEY,
  document_id   INTEGER NOT NULL REFERENCES documents(id),
  paid_on       TEXT NOT NULL,
  amount_cents  INTEGER NOT NULL,
  method        TEXT CHECK (method IN ('interac', 'depot_direct', 'cheque', 'carte', 'comptant', 'autre')),
  note          TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_payments_document ON payments(document_id);

CREATE TABLE expense_reports (
  id                 INTEGER PRIMARY KEY,
  number             TEXT UNIQUE,                    -- H1Y-NF-0001
  user_id            INTEGER NOT NULL REFERENCES users(id),
  title              TEXT,
  period_start       TEXT,
  period_end         TEXT,
  status             TEXT NOT NULL DEFAULT 'brouillon'
                     CHECK (status IN ('brouillon', 'soumise', 'approuvee', 'remboursee')),
  approved_by        INTEGER REFERENCES users(id),
  approved_at        TEXT,
  reimbursed_on      TEXT,
  reimbursed_method  TEXT,
  reimbursed_cents   INTEGER,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Dépenses, kilométrage ET factures de pigistes.
CREATE TABLE expenses (
  id                   INTEGER PRIMARY KEY,
  type                 TEXT NOT NULL DEFAULT 'depense' CHECK (type IN ('depense', 'kilometrage', 'pigiste')),
  date                 TEXT NOT NULL,
  vendor               TEXT,
  collaborator_id      INTEGER REFERENCES collaborators(id),
  vendor_invoice_no    TEXT,
  description          TEXT,
  category             TEXT,
  subtotal_cents       INTEGER NOT NULL DEFAULT 0,
  gst_cents            INTEGER NOT NULL DEFAULT 0,
  qst_cents            INTEGER NOT NULL DEFAULT 0,
  tip_cents            INTEGER NOT NULL DEFAULT 0,
  total_cents          INTEGER NOT NULL DEFAULT 0,
  km                   REAL,
  km_rate_cents        INTEGER,
  trip                 TEXT,
  project_id           INTEGER REFERENCES projects(id),
  line_id              INTEGER REFERENCES document_lines(id),
  julien_pct           INTEGER NOT NULL DEFAULT 50 CHECK (julien_pct BETWEEN 0 AND 100),
  paid_with            TEXT NOT NULL DEFAULT 'compagnie' CHECK (paid_with IN ('compagnie', 'julien', 'manon')),
  reimbursement_status TEXT CHECK (reimbursement_status IN ('a_rembourser', 'dans_note', 'remboursee')),
  expense_report_id    INTEGER REFERENCES expense_reports(id),
  is_capital           INTEGER NOT NULL DEFAULT 0,       -- immobilisation
  status               TEXT NOT NULL DEFAULT 'payee' CHECK (status IN ('a_payer', 'payee')),
  due_date             TEXT,
  paid_on              TEXT,
  payment_method       TEXT,
  rebillable           INTEGER NOT NULL DEFAULT 0,
  client_invoice_id    INTEGER REFERENCES documents(id),
  file_key             TEXT,                             -- reçu dans R2
  source               TEXT NOT NULL DEFAULT 'formulaire' CHECK (source IN ('formulaire', 'claude')),
  created_by           INTEGER REFERENCES users(id),
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_expenses_date ON expenses(date);
CREATE INDEX idx_expenses_project ON expenses(project_id);
CREATE INDEX idx_expenses_collaborator ON expenses(collaborator_id);

CREATE TABLE partner_movements (
  id                 INTEGER PRIMARY KEY,
  date               TEXT NOT NULL,
  user_id            INTEGER NOT NULL REFERENCES users(id),
  type               TEXT NOT NULL CHECK (type IN ('retrait', 'apport', 'remboursement_note')),
  amount_cents       INTEGER NOT NULL,
  nature             TEXT CHECK (nature IN ('salaire', 'dividende', 'avance', 'remboursement_avance', 'autre')),
  expense_report_id  INTEGER REFERENCES expense_reports(id),
  note               TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_movements_user ON partner_movements(user_id, date);
