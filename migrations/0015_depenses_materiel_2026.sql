-- Achats de matériel 2026 payés avec la carte de la compagnie (factures Apple et Amazon).
-- Idempotent : rien n'est recréé si le n° de facture existe déjà.
INSERT INTO expenses (type, date, vendor, vendor_invoice_no, description, category_id, subtotal_cents, gst_cents, qst_cents, total_cents,
  julien_pct, is_capital, paid_with, status, paid_on)
SELECT 'depense', v.date, v.vendor, v.inv, v.descr, (SELECT id FROM expense_categories WHERE name = 'Matériel'),
  v.ht, v.gst, v.qst, v.ht + v.gst + v.qst, v.pct, v.capital, 'compagnie', 'payee', v.date
FROM (
  SELECT '2026-03-25' AS date, 'Apple' AS vendor, 'MC60614634' AS inv, 'MacBook Air 13,6" — 16 Go / 1 To' AS descr, 179900 AS ht, 8995 AS gst, 17945 AS qst, 0 AS pct, 1 AS capital
  UNION ALL SELECT '2026-05-05', 'Amazon', 'CA61FHANUACCUI', 'AirPods Pro 3', 27855, 1393, 2780, 50, 0
  UNION ALL SELECT '2026-05-24', 'Amazon', 'CA61N72O9ACCUI', 'Carte graphique Asus RTX 5080 16 Go', 180999, 9050, 18055, 100, 1
  UNION ALL SELECT '2026-05-24', 'Amazon (TD Synnex)', 'CA643XN35FII', 'Disque dur externe LaCie Rugged 2 To', 20999, 1050, 2095, 0, 0
) v
WHERE NOT EXISTS (SELECT 1 FROM expenses e WHERE e.vendor_invoice_no = v.inv);
