-- Abonnements : montant prévu de la prochaine échéance (dans la devise de la facture)
-- et échéances sautées (mois sans frais).
ALTER TABLE expenses ADD COLUMN next_subtotal_cents INTEGER;
ALTER TABLE expenses ADD COLUMN skipped_through TEXT;
