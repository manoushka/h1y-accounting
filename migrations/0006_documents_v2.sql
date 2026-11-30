-- Étape 2 : paramètres du studio, code client, numérotation par année, lignes à sections.

CREATE TABLE settings (
  key    TEXT PRIMARY KEY,
  value  TEXT
);
INSERT INTO settings (key, value) VALUES
  ('studio_name', 'Studio H1Y inc.'),
  ('address_line1', '3032, rue Dandurand'),
  ('city', 'Montréal'),
  ('province', 'QC'),
  ('postal_code', 'H1Y 1T8'),
  ('country', 'Canada'),
  ('neq', '1181710790'),
  ('phone', '514 292-8242'),
  ('email', 'manon.mialet@gmail.com'),
  ('website', NULL),
  ('gst_number', NULL),
  ('qst_number', NULL),
  ('payment_terms_days', '30'),
  ('quote_validity_days', '30'),
  ('invoice_notes', 'Les montants sont en dollars canadiens. Paiement par virement Interac ou dépôt direct.'),
  ('quote_notes', 'Les montants identifiés sont en dollars canadiens.'),
  ('quote_terms', 'Cette proposition est valable pour acceptation par le Client pendant 30 jours à partir de sa présentation. Passé ce délai, elle sera considérée comme nulle et non avenue.

Sont exclus des Services : les coûts de licences logicielles, d''hébergement ou d''autres outils nécessaires, et la création de contenu supplémentaire non spécifiée ci-dessus.

En cas d''annulation par le Client après le début des Services, les sommes déjà payées ne sont pas remboursables et toute prestation commencée sera facturée au prorata.

Tout retard de paiement pourra entraîner la suspension des Services jusqu''à régularisation.');

-- Code client de 3 lettres (ROM, SHE…) ajouté à la fin des numéros.
ALTER TABLE clients ADD COLUMN code TEXT;
CREATE UNIQUE INDEX idx_clients_code ON clients(code);

-- Compteurs par type et par année : F-2027-001, D-2027-001.
DROP TABLE counters;
CREATE TABLE doc_counters (
  type   TEXT NOT NULL CHECK (type IN ('devis', 'facture', 'note_frais')),
  year   INTEGER NOT NULL,
  value  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (type, year)
);

-- Documents : titre du mandat + coordonnées figées à l'envoi.
ALTER TABLE documents ADD COLUMN title TEXT;
ALTER TABLE documents ADD COLUMN bill_to TEXT;   -- JSON du client au moment de l'envoi
ALTER TABLE documents ADD COLUMN seller TEXT;    -- JSON du studio au moment de l'envoi

-- Lignes : sections (titres de groupe), détails sous le titre, unité.
ALTER TABLE document_lines ADD COLUMN kind TEXT NOT NULL DEFAULT 'item' CHECK (kind IN ('item', 'section'));
ALTER TABLE document_lines ADD COLUMN details TEXT;
ALTER TABLE document_lines ADD COLUMN unit TEXT;
