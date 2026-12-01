-- Figma (factures en CAD, Figma Canada) imputées à Julien.
-- Abonnement mensuel (avril → novembre 2026) + un siège annuel (septembre 2026).
-- Taxes : TPS 5 % et TVQ 9,975 % ; la TVQ est ajustée au cent pour tomber sur le total de chaque facture.

INSERT INTO expenses (type, date, vendor, vendor_invoice_no, description, category_id, subtotal_cents, gst_cents, qst_cents, total_cents,
  julien_pct, paid_with, status, paid_on, recurrence, recurrence_active, recurring_from)
SELECT 'depense', '2026-04-05', 'Figma', 'B2143276-0022', 'Figma Professional — sièges Full et Dev (mensuel, avec prorata)', (SELECT id FROM expense_categories WHERE name = 'Logiciels et abonnements'), 6010, 301, 598, 6909, 100, 'compagnie', 'payee', '2026-04-05', 'mensuelle', 1, NULL
WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE vendor_invoice_no = 'B2143276-0022');
INSERT INTO expenses (type, date, vendor, vendor_invoice_no, description, category_id, subtotal_cents, gst_cents, qst_cents, total_cents,
  julien_pct, paid_with, status, paid_on, recurrence, recurrence_active, recurring_from)
SELECT 'depense', '2026-05-05', 'Figma', 'B2143276-0023', 'Figma Professional — siège Full (mensuel)', (SELECT id FROM expense_categories WHERE name = 'Logiciels et abonnements'), 2700, 135, 269, 3104, 100, 'compagnie', 'payee', '2026-05-05', NULL, 1, (SELECT id FROM expenses WHERE vendor_invoice_no = 'B2143276-0022')
WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE vendor_invoice_no = 'B2143276-0023');
INSERT INTO expenses (type, date, vendor, vendor_invoice_no, description, category_id, subtotal_cents, gst_cents, qst_cents, total_cents,
  julien_pct, paid_with, status, paid_on, recurrence, recurrence_active, recurring_from)
SELECT 'depense', '2026-06-05', 'Figma', 'B2143276-0024', 'Figma Professional — siège Full (mensuel)', (SELECT id FROM expense_categories WHERE name = 'Logiciels et abonnements'), 2700, 135, 269, 3104, 100, 'compagnie', 'payee', '2026-06-05', NULL, 1, (SELECT id FROM expenses WHERE vendor_invoice_no = 'B2143276-0022')
WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE vendor_invoice_no = 'B2143276-0024');
INSERT INTO expenses (type, date, vendor, vendor_invoice_no, description, category_id, subtotal_cents, gst_cents, qst_cents, total_cents,
  julien_pct, paid_with, status, paid_on, recurrence, recurrence_active, recurring_from)
SELECT 'depense', '2026-07-05', 'Figma', 'B2143276-0025', 'Figma Professional — siège Full (mensuel)', (SELECT id FROM expense_categories WHERE name = 'Logiciels et abonnements'), 2700, 135, 269, 3104, 100, 'compagnie', 'payee', '2026-07-05', NULL, 1, (SELECT id FROM expenses WHERE vendor_invoice_no = 'B2143276-0022')
WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE vendor_invoice_no = 'B2143276-0025');
INSERT INTO expenses (type, date, vendor, vendor_invoice_no, description, category_id, subtotal_cents, gst_cents, qst_cents, total_cents,
  julien_pct, paid_with, status, paid_on, recurrence, recurrence_active, recurring_from)
SELECT 'depense', '2026-08-05', 'Figma', 'B2143276-0026', 'Figma Professional — siège Full (mensuel)', (SELECT id FROM expense_categories WHERE name = 'Logiciels et abonnements'), 2700, 135, 269, 3104, 100, 'compagnie', 'payee', '2026-08-05', NULL, 1, (SELECT id FROM expenses WHERE vendor_invoice_no = 'B2143276-0022')
WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE vendor_invoice_no = 'B2143276-0026');
INSERT INTO expenses (type, date, vendor, vendor_invoice_no, description, category_id, subtotal_cents, gst_cents, qst_cents, total_cents,
  julien_pct, paid_with, status, paid_on, recurrence, recurrence_active, recurring_from)
SELECT 'depense', '2026-09-05', 'Figma', 'B2143276-0028', 'Figma Professional — siège Full (mensuel)', (SELECT id FROM expense_categories WHERE name = 'Logiciels et abonnements'), 2700, 135, 269, 3104, 100, 'compagnie', 'payee', '2026-09-05', NULL, 1, (SELECT id FROM expenses WHERE vendor_invoice_no = 'B2143276-0022')
WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE vendor_invoice_no = 'B2143276-0028');
INSERT INTO expenses (type, date, vendor, vendor_invoice_no, description, category_id, subtotal_cents, gst_cents, qst_cents, total_cents,
  julien_pct, paid_with, status, paid_on, recurrence, recurrence_active, recurring_from)
SELECT 'depense', '2026-10-05', 'Figma', 'B2143276-0029', 'Figma Professional — siège Full (mensuel)', (SELECT id FROM expense_categories WHERE name = 'Logiciels et abonnements'), 2700, 135, 269, 3104, 100, 'compagnie', 'payee', '2026-10-05', NULL, 1, (SELECT id FROM expenses WHERE vendor_invoice_no = 'B2143276-0022')
WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE vendor_invoice_no = 'B2143276-0029');
INSERT INTO expenses (type, date, vendor, vendor_invoice_no, description, category_id, subtotal_cents, gst_cents, qst_cents, total_cents,
  julien_pct, paid_with, status, paid_on, recurrence, recurrence_active, recurring_from)
SELECT 'depense', '2026-11-05', 'Figma', 'B2143276-0030', 'Figma Professional — siège Full (mensuel) + 2e siège au prorata', (SELECT id FROM expense_categories WHERE name = 'Logiciels et abonnements'), 4442, 222, 443, 5107, 100, 'compagnie', 'payee', '2026-11-05', NULL, 1, (SELECT id FROM expenses WHERE vendor_invoice_no = 'B2143276-0022')
WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE vendor_invoice_no = 'B2143276-0030');
INSERT INTO expenses (type, date, vendor, vendor_invoice_no, description, category_id, subtotal_cents, gst_cents, qst_cents, total_cents,
  julien_pct, paid_with, status, paid_on, recurrence, recurrence_active, recurring_from)
SELECT 'depense', '2026-09-05', 'Figma', 'B2143276-0027', 'Figma Professional — siège Full (annuel)', (SELECT id FROM expense_categories WHERE name = 'Logiciels et abonnements'), 25200, 1260, 2514, 28974, 100, 'compagnie', 'payee', '2026-09-05', 'annuelle', 1, NULL
WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE vendor_invoice_no = 'B2143276-0027');
