-- Tableau de bord v2 : déclarations TPS/TVQ faites et taux d'impôt estimé de la compagnie.

CREATE TABLE tax_filings (
  id           INTEGER PRIMARY KEY,
  period_from  TEXT NOT NULL,
  period_to    TEXT NOT NULL,
  filed_on     TEXT,                    -- date de la déclaration (inconnue pour celles faites avant le portail)
  gst_cents    INTEGER,
  qst_cents    INTEGER,
  user_id      INTEGER REFERENCES users(id),
  note         TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (period_from, period_to)
);

-- Les trois premiers trimestres de 2026 sont déjà déclarés (hors portail).
INSERT INTO tax_filings (period_from, period_to, note) VALUES
  ('2026-01-01', '2026-03-31', 'Déclarée avant le portail'),
  ('2026-04-01', '2026-06-30', 'Déclarée avant le portail'),
  ('2026-07-01', '2026-09-30', 'Déclarée avant le portail');

-- Impôt de la compagnie, estimé : 9 % fédéral + 11,5 % Québec (moins de 5 500 heures rémunérées).
INSERT INTO settings (key, value) VALUES ('corp_tax_rate', '20.5') ON CONFLICT(key) DO NOTHING;
