-- Dépenses en devise (USD) : montants d'origine + taux, convertis en CAD.
ALTER TABLE expenses ADD COLUMN currency TEXT NOT NULL DEFAULT 'CAD';
ALTER TABLE expenses ADD COLUMN fx_subtotal_cents INTEGER;
ALTER TABLE expenses ADD COLUMN fx_gst_cents INTEGER;
ALTER TABLE expenses ADD COLUMN fx_qst_cents INTEGER;
ALTER TABLE expenses ADD COLUMN fx_tip_cents INTEGER;
ALTER TABLE expenses ADD COLUMN fx_rate REAL;
-- 'banque_du_canada' (taux du jour) ou 'releve' (montant réel débité sur la carte).
ALTER TABLE expenses ADD COLUMN fx_source TEXT;

-- Cache des taux de la Banque du Canada (1 USD = x CAD).
CREATE TABLE fx_rates (
  currency  TEXT NOT NULL,
  date      TEXT NOT NULL,
  rate      REAL NOT NULL,
  PRIMARY KEY (currency, date)
);

-- Notion Business (1 membre) : abonnement mensuel en USD depuis le 19 janvier 2026, imputé à Julien.
-- 24,00 US$ + 3,59 US$ de taxes (TPS 1,20 + TVQ 2,39). Les CAD sont calculés par le portail
-- au taux de la Banque du Canada de chaque date (fx_rate NULL = conversion à faire).
INSERT INTO expenses (type, date, vendor, description, category_id, currency, fx_subtotal_cents, fx_gst_cents, fx_qst_cents, fx_tip_cents,
  subtotal_cents, gst_cents, qst_cents, tip_cents, total_cents, julien_pct, paid_with, status, paid_on, recurrence, recurrence_active)
SELECT 'depense', '2026-01-19', 'Notion', 'Notion Business — 1 membre', (SELECT id FROM expense_categories WHERE name = 'Logiciels et abonnements'),
  'USD', 2400, 120, 239, 0, 0, 0, 0, 0, 0, 100, 'compagnie', 'payee', '2026-01-19', 'mensuelle', 1
WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE vendor = 'Notion' AND recurrence IS NOT NULL);
