-- Fréquence de déclaration TPS/TVQ (sert au découpage par défaut du rapport de taxes).
INSERT INTO settings (key, value) VALUES ('tax_filing_frequency', 'trimestrielle') ON CONFLICT(key) DO NOTHING;
