-- Pied de page légal (NEQ · TPS · TVQ) : toujours sur les factures, facultatif sur les devis.
ALTER TABLE documents ADD COLUMN show_legal_footer INTEGER NOT NULL DEFAULT 1;
UPDATE documents SET show_legal_footer = 0 WHERE type = 'devis';
