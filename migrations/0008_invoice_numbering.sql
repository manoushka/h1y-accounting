-- Factures : H1Y-2026-01 (suite de Wave). Les factures Wave vont au moins jusqu'à H1Y-2026-03,
-- donc la prochaine facture du portail en 2026 sera au minimum H1Y-2026-04 (réglable dans Paramètres).
INSERT INTO doc_counters (type, year, value) VALUES ('facture', 2026, 3)
  ON CONFLICT(type, year) DO UPDATE SET value = max(value, 3);

-- Le délai de paiement est indiqué dans les conditions (l'échéance n'apparaît plus sur la facture).
UPDATE settings SET value = 'Paiement dû dans les 30 jours suivant la date de facturation.'
  WHERE key = 'invoice_terms' AND (value IS NULL OR value = '');
INSERT OR IGNORE INTO settings (key, value) VALUES ('invoice_terms', 'Paiement dû dans les 30 jours suivant la date de facturation.');
