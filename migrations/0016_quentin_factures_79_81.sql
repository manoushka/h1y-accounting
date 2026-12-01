-- Quentin Castellano : la part pigiste Slab (3 800 $) correspond à deux factures de 1 900 $ + taxes.
-- Facture 79 (28 juin 2026, 1er versement 50 %) et facture 81 (10 sept. 2026, solde 50 %).

-- Fiche du pigiste (coordonnées et numéros de taxes, utiles pour le T4A).
UPDATE collaborators SET
  kind = 'autonome',
  email = COALESCE(email, 'quentincastellano@gmail.com'),
  phone = COALESCE(phone, '438 930-9887'),
  postal_address = COALESCE(postal_address, '8, rue des Bois-Verts' || char(10) || 'Ham-Sud (Québec) J0B 3J0'),
  gst_number = COALESCE(gst_number, '71858 5219 RT 0001'),
  qst_number = COALESCE(qst_number, '40 2746 6490 TQ 0001')
WHERE lower(name) = 'quentin castellano';

-- L'ancienne ligne de 3 800 $ devient la facture 79.
UPDATE expenses SET
  date = '2026-06-28', vendor_invoice_no = '79',
  description = 'Refonte site SLAB — 1er versement 50 % (facture 1/2)',
  subtotal_cents = 190000, gst_cents = 9500, qst_cents = 18953, tip_cents = 0, total_cents = 218453,
  due_date = '2026-07-28', paid_on = '2026-06-28', updated_at = datetime('now')
WHERE type = 'pigiste' AND vendor_invoice_no IS NULL AND subtotal_cents = 380000
  AND collaborator_id = (SELECT id FROM collaborators WHERE lower(name) = 'quentin castellano')
  AND line_id IN (SELECT l.id FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.number = 'H1Y-2026-00');

-- Facture 81 : même projet, même ligne liée et même imputation que la 79.
INSERT INTO expenses (type, date, collaborator_id, vendor_invoice_no, description, subtotal_cents, gst_cents, qst_cents, total_cents,
  project_id, line_id, julien_pct, status, due_date, paid_on, paid_with)
SELECT 'pigiste', '2026-09-10', e.collaborator_id, '81', 'Refonte site SLAB — solde 50 % à la livraison (facture 2/2)',
  190000, 9500, 18953, 218453, e.project_id, e.line_id, e.julien_pct, 'payee', '2026-10-10', '2026-09-10', 'compagnie'
FROM expenses e
WHERE e.type = 'pigiste' AND e.vendor_invoice_no = '79'
  AND e.collaborator_id = (SELECT id FROM collaborators WHERE lower(name) = 'quentin castellano')
  AND NOT EXISTS (SELECT 1 FROM expenses x WHERE x.type = 'pigiste' AND x.vendor_invoice_no = '81'
                  AND x.collaborator_id = e.collaborator_id);
