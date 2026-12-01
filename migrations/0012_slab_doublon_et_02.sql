-- H1Y-2026-02 : Julien 200 $ / Manon 600 $ (25 %).
UPDATE document_lines SET julien_pct = 25
WHERE kind = 'item' AND document_id = (SELECT id FROM documents WHERE number = 'H1Y-2026-02');

-- Slab : on garde la fiche saisie à la main (« SLAB Rosemont ») et on supprime
-- le doublon créé par l'import (« Slab Rosemont »). Rien ne se passe si la fiche manuelle n'existe pas.
UPDATE projects
SET client_id = (SELECT id FROM clients WHERE lower(company) LIKE 'slab%' AND company <> 'Slab Rosemont' ORDER BY id LIMIT 1)
WHERE client_id = (SELECT id FROM clients WHERE company = 'Slab Rosemont' ORDER BY id DESC LIMIT 1)
  AND EXISTS (SELECT 1 FROM clients WHERE lower(company) LIKE 'slab%' AND company <> 'Slab Rosemont');

UPDATE documents SET bill_to = (
  SELECT json_object('company', c.company, 'contact_name', c.contact_name, 'email', c.email, 'phone', c.phone, 'address_line1', c.address_line1,
    'address_line2', c.address_line2, 'city', c.city, 'province', c.province, 'postal_code', c.postal_code, 'country', c.country, 'language', c.language)
  FROM clients c WHERE c.id = (SELECT id FROM clients WHERE lower(company) LIKE 'slab%' AND company <> 'Slab Rosemont' ORDER BY id LIMIT 1))
WHERE number = 'H1Y-2026-00'
  AND EXISTS (SELECT 1 FROM clients WHERE lower(company) LIKE 'slab%' AND company <> 'Slab Rosemont');

DELETE FROM clients
WHERE company = 'Slab Rosemont'
  AND EXISTS (SELECT 1 FROM clients WHERE lower(company) LIKE 'slab%' AND company <> 'Slab Rosemont')
  AND NOT EXISTS (SELECT 1 FROM projects p WHERE p.client_id = clients.id);
