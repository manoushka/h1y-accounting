-- Import depuis Wave : Romeo & Fils (si pas déjà saisi à la main).
INSERT INTO clients (company, contact_name, email, phone, language, address_line1, city, province, postal_code, country)
SELECT 'Romeo & Fils', 'France-Aimy Tremblay', 'france@romeoetfils.com', '514 507-5827', 'fr',
       '160, rue Saint-Viateur Est, #509', 'Montréal', 'QC', 'H2T 1A8', 'Canada'
WHERE NOT EXISTS (
  SELECT 1 FROM clients
  WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) = 'romeo & fils'
);
