-- Adresse de facturation structurée (pour les devis et factures) + site web.
ALTER TABLE clients ADD COLUMN website TEXT;
ALTER TABLE clients ADD COLUMN address_line1 TEXT;
ALTER TABLE clients ADD COLUMN address_line2 TEXT;
ALTER TABLE clients ADD COLUMN city TEXT;
ALTER TABLE clients ADD COLUMN province TEXT;
ALTER TABLE clients ADD COLUMN postal_code TEXT;
ALTER TABLE clients ADD COLUMN country TEXT DEFAULT 'Canada';
UPDATE clients SET address_line1 = billing_address WHERE billing_address IS NOT NULL;
ALTER TABLE clients DROP COLUMN billing_address;
