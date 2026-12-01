-- Étape 3a : dépenses de la compagnie, kilométrage, factures de pigistes, abonnements.

CREATE TABLE expense_categories (
  id        INTEGER PRIMARY KEY,
  name      TEXT NOT NULL UNIQUE,
  position  INTEGER NOT NULL DEFAULT 0,
  hidden    INTEGER NOT NULL DEFAULT 0
);
INSERT INTO expense_categories (name, position) VALUES
  ('Logiciels et abonnements', 1), ('Matériel', 2), ('Repas et représentation', 3), ('Déplacements', 4),
  ('Bureau', 5), ('Formation', 6), ('Frais bancaires', 7), ('Autre', 8);

ALTER TABLE expenses ADD COLUMN category_id INTEGER REFERENCES expense_categories(id);
-- Abonnement : la dépense « modèle » porte la fréquence ; les suivantes pointent vers elle.
ALTER TABLE expenses ADD COLUMN recurrence TEXT CHECK (recurrence IN ('mensuelle', 'annuelle'));
ALTER TABLE expenses ADD COLUMN recurrence_active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE expenses ADD COLUMN recurring_from INTEGER REFERENCES expenses(id) ON DELETE SET NULL;
-- Pièce jointe (Google Drive).
ALTER TABLE expenses ADD COLUMN file_name TEXT;
ALTER TABLE expenses ADD COLUMN file_url TEXT;
CREATE INDEX idx_expenses_recurring ON expenses(recurring_from);

INSERT INTO settings (key, value) VALUES ('km_rate_cents', '72') ON CONFLICT(key) DO NOTHING;

-- Slab : la part de Quentin devient sa facture de pigiste (au lieu d'un coût prévu),
-- avec la même répartition que la ligne → Julien 2 000 $ / Manon 200 $ net.
INSERT INTO expenses (type, date, collaborator_id, description, subtotal_cents, total_cents, project_id, line_id, julien_pct, status, paid_on, category_id)
SELECT 'pigiste', d.issue_date, pc.collaborator_id, 'Part pigiste — ' || d.title, pc.amount_cents, pc.amount_cents, d.project_id, l.id, l.julien_pct, 'payee', d.issue_date, NULL
FROM planned_costs pc
JOIN document_lines l ON l.id = pc.line_id
JOIN documents d ON d.id = l.document_id
WHERE d.number = 'H1Y-2026-00'
  AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.type = 'pigiste' AND e.line_id = l.id);
DELETE FROM planned_costs WHERE line_id IN (
  SELECT l.id FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.number = 'H1Y-2026-00');
