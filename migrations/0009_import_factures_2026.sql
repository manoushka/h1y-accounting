-- Import de l'historique 2026 (tableur « Devis Facture H1Y »).
-- Les numéros 04, 06 et 07 (devis non facturés) ne sont pas importés.
-- Idempotent : rien n'est recréé si le numéro existe déjà.

INSERT INTO clients (company, language, country)
SELECT 'Slab', 'fr', 'Canada'
WHERE NOT EXISTS (SELECT 1 FROM clients WHERE lower(company) = 'slab');

INSERT INTO collaborators (name, kind)
SELECT 'Quentin Castellano', 'autonome'
WHERE NOT EXISTS (SELECT 1 FROM collaborators WHERE lower(name) = 'quentin castellano');

INSERT INTO projects (client_id, name, status)
SELECT (SELECT id FROM clients WHERE lower(company) = 'slab' ORDER BY id LIMIT 1), 'Mandats 2026 (import Wave)', 'livre'
WHERE (SELECT id FROM clients WHERE lower(company) = 'slab' ORDER BY id LIMIT 1) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(company) = 'slab' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)');

INSERT INTO projects (client_id, name, status)
SELECT (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1), 'Mandats 2026 (import Wave)', 'livre'
WHERE (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)');

-- H1Y-2026-00 · Reskin rapide · 6000 $ HT
INSERT INTO documents (type, number, project_id, status, issue_date, sent_at, title, subtotal_cents, gst_cents, qst_cents, total_cents,
  invoice_mode, notes, terms, public_token, seller, bill_to, created_at)
SELECT 'facture', 'H1Y-2026-00', (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(company) = 'slab' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1), 'payee', '2026-09-10', '2026-09-10', 'Reskin rapide', 600000, 30000, 59850, 689850,
  'totalite', (SELECT value FROM settings WHERE key = 'invoice_notes'), (SELECT value FROM settings WHERE key = 'invoice_terms'), lower(hex(randomblob(16))), (SELECT json_object('name', max(CASE key WHEN 'studio_name' THEN value END), 'address_line1', max(CASE key WHEN 'address_line1' THEN value END),
  'address_line2', max(CASE key WHEN 'address_line2' THEN value END), 'city', max(CASE key WHEN 'city' THEN value END),
  'province', max(CASE key WHEN 'province' THEN value END), 'postal_code', max(CASE key WHEN 'postal_code' THEN value END),
  'country', max(CASE key WHEN 'country' THEN value END), 'neq', max(CASE key WHEN 'neq' THEN value END),
  'phone', max(CASE key WHEN 'phone' THEN value END), 'email', max(CASE key WHEN 'email' THEN value END),
  'website', max(CASE key WHEN 'website' THEN value END), 'gst_number', max(CASE key WHEN 'gst_number' THEN value END),
  'qst_number', max(CASE key WHEN 'qst_number' THEN value END)) FROM settings), (SELECT json_object('company', company, 'contact_name', contact_name, 'email', email, 'phone', phone, 'address_line1', address_line1, 'address_line2', address_line2, 'city', city, 'province', province, 'postal_code', postal_code, 'country', country, 'language', language) FROM clients WHERE id = (SELECT id FROM clients WHERE lower(company) = 'slab' ORDER BY id LIMIT 1)), '2026-09-10 12:00:00'
WHERE (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(company) = 'slab' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM documents WHERE number = 'H1Y-2026-00');
INSERT INTO document_lines (document_id, position, kind, description, quantity, unit, unit_price_cents, amount_cents, julien_pct)
SELECT id, 0, 'item', 'Reskin rapide', 1, 'forfait', 600000, 600000, 90.909091
FROM documents WHERE number = 'H1Y-2026-00' AND NOT EXISTS (SELECT 1 FROM document_lines l WHERE l.document_id = documents.id);

INSERT INTO payments (document_id, paid_on, amount_cents, note)
SELECT id, '2026-09-10', 689850, 'Import (date de paiement inconnue : date de facture)'
FROM documents WHERE number = 'H1Y-2026-00' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.document_id = documents.id);

-- H1Y-2026-01 · Nouveau logo · 450 $ HT
INSERT INTO documents (type, number, project_id, status, issue_date, sent_at, title, subtotal_cents, gst_cents, qst_cents, total_cents,
  invoice_mode, notes, terms, public_token, seller, bill_to, created_at)
SELECT 'facture', 'H1Y-2026-01', (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1), 'payee', '2026-01-23', '2026-01-23', 'Nouveau logo', 45000, 2250, 4489, 51739,
  'totalite', (SELECT value FROM settings WHERE key = 'invoice_notes'), (SELECT value FROM settings WHERE key = 'invoice_terms'), lower(hex(randomblob(16))), (SELECT json_object('name', max(CASE key WHEN 'studio_name' THEN value END), 'address_line1', max(CASE key WHEN 'address_line1' THEN value END),
  'address_line2', max(CASE key WHEN 'address_line2' THEN value END), 'city', max(CASE key WHEN 'city' THEN value END),
  'province', max(CASE key WHEN 'province' THEN value END), 'postal_code', max(CASE key WHEN 'postal_code' THEN value END),
  'country', max(CASE key WHEN 'country' THEN value END), 'neq', max(CASE key WHEN 'neq' THEN value END),
  'phone', max(CASE key WHEN 'phone' THEN value END), 'email', max(CASE key WHEN 'email' THEN value END),
  'website', max(CASE key WHEN 'website' THEN value END), 'gst_number', max(CASE key WHEN 'gst_number' THEN value END),
  'qst_number', max(CASE key WHEN 'qst_number' THEN value END)) FROM settings), (SELECT json_object('company', company, 'contact_name', contact_name, 'email', email, 'phone', phone, 'address_line1', address_line1, 'address_line2', address_line2, 'city', city, 'province', province, 'postal_code', postal_code, 'country', country, 'language', language) FROM clients WHERE id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1)), '2026-01-23 12:00:00'
WHERE (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM documents WHERE number = 'H1Y-2026-01');
INSERT INTO document_lines (document_id, position, kind, description, quantity, unit, unit_price_cents, amount_cents, julien_pct)
SELECT id, 0, 'item', 'Nouveau logo', 1, 'forfait', 45000, 45000, 0.0
FROM documents WHERE number = 'H1Y-2026-01' AND NOT EXISTS (SELECT 1 FROM document_lines l WHERE l.document_id = documents.id);

INSERT INTO payments (document_id, paid_on, amount_cents, note)
SELECT id, '2026-01-23', 51739, 'Import (date de paiement inconnue : date de facture)'
FROM documents WHERE number = 'H1Y-2026-01' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.document_id = documents.id);

-- H1Y-2026-02 · Ajustements rapides · 800 $ HT
INSERT INTO documents (type, number, project_id, status, issue_date, sent_at, title, subtotal_cents, gst_cents, qst_cents, total_cents,
  invoice_mode, notes, terms, public_token, seller, bill_to, created_at)
SELECT 'facture', 'H1Y-2026-02', (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1), 'payee', '2026-01-30', '2026-01-30', 'Ajustements rapides', 80000, 4000, 7980, 91980,
  'totalite', (SELECT value FROM settings WHERE key = 'invoice_notes'), (SELECT value FROM settings WHERE key = 'invoice_terms'), lower(hex(randomblob(16))), (SELECT json_object('name', max(CASE key WHEN 'studio_name' THEN value END), 'address_line1', max(CASE key WHEN 'address_line1' THEN value END),
  'address_line2', max(CASE key WHEN 'address_line2' THEN value END), 'city', max(CASE key WHEN 'city' THEN value END),
  'province', max(CASE key WHEN 'province' THEN value END), 'postal_code', max(CASE key WHEN 'postal_code' THEN value END),
  'country', max(CASE key WHEN 'country' THEN value END), 'neq', max(CASE key WHEN 'neq' THEN value END),
  'phone', max(CASE key WHEN 'phone' THEN value END), 'email', max(CASE key WHEN 'email' THEN value END),
  'website', max(CASE key WHEN 'website' THEN value END), 'gst_number', max(CASE key WHEN 'gst_number' THEN value END),
  'qst_number', max(CASE key WHEN 'qst_number' THEN value END)) FROM settings), (SELECT json_object('company', company, 'contact_name', contact_name, 'email', email, 'phone', phone, 'address_line1', address_line1, 'address_line2', address_line2, 'city', city, 'province', province, 'postal_code', postal_code, 'country', country, 'language', language) FROM clients WHERE id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1)), '2026-01-30 12:00:00'
WHERE (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM documents WHERE number = 'H1Y-2026-02');
INSERT INTO document_lines (document_id, position, kind, description, quantity, unit, unit_price_cents, amount_cents, julien_pct)
SELECT id, 0, 'item', 'Ajustements rapides', 1, 'forfait', 80000, 80000, 12.5
FROM documents WHERE number = 'H1Y-2026-02' AND NOT EXISTS (SELECT 1 FROM document_lines l WHERE l.document_id = documents.id);

INSERT INTO payments (document_id, paid_on, amount_cents, note)
SELECT id, '2026-01-30', 91980, 'Import (date de paiement inconnue : date de facture)'
FROM documents WHERE number = 'H1Y-2026-02' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.document_id = documents.id);

-- H1Y-2026-03 · Ajout page photo · 1400 $ HT
INSERT INTO documents (type, number, project_id, status, issue_date, sent_at, title, subtotal_cents, gst_cents, qst_cents, total_cents,
  invoice_mode, notes, terms, public_token, seller, bill_to, created_at)
SELECT 'facture', 'H1Y-2026-03', (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1), 'payee', '2026-02-14', '2026-02-14', 'Ajout page photo', 140000, 7000, 13965, 160965,
  'totalite', (SELECT value FROM settings WHERE key = 'invoice_notes'), (SELECT value FROM settings WHERE key = 'invoice_terms'), lower(hex(randomblob(16))), (SELECT json_object('name', max(CASE key WHEN 'studio_name' THEN value END), 'address_line1', max(CASE key WHEN 'address_line1' THEN value END),
  'address_line2', max(CASE key WHEN 'address_line2' THEN value END), 'city', max(CASE key WHEN 'city' THEN value END),
  'province', max(CASE key WHEN 'province' THEN value END), 'postal_code', max(CASE key WHEN 'postal_code' THEN value END),
  'country', max(CASE key WHEN 'country' THEN value END), 'neq', max(CASE key WHEN 'neq' THEN value END),
  'phone', max(CASE key WHEN 'phone' THEN value END), 'email', max(CASE key WHEN 'email' THEN value END),
  'website', max(CASE key WHEN 'website' THEN value END), 'gst_number', max(CASE key WHEN 'gst_number' THEN value END),
  'qst_number', max(CASE key WHEN 'qst_number' THEN value END)) FROM settings), (SELECT json_object('company', company, 'contact_name', contact_name, 'email', email, 'phone', phone, 'address_line1', address_line1, 'address_line2', address_line2, 'city', city, 'province', province, 'postal_code', postal_code, 'country', country, 'language', language) FROM clients WHERE id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1)), '2026-02-14 12:00:00'
WHERE (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM documents WHERE number = 'H1Y-2026-03');
INSERT INTO document_lines (document_id, position, kind, description, quantity, unit, unit_price_cents, amount_cents, julien_pct)
SELECT id, 0, 'item', 'Ajout page photo', 1, 'forfait', 140000, 140000, 42.857143
FROM documents WHERE number = 'H1Y-2026-03' AND NOT EXISTS (SELECT 1 FROM document_lines l WHERE l.document_id = documents.id);

INSERT INTO payments (document_id, paid_on, amount_cents, note)
SELECT id, '2026-02-14', 160965, 'Import (date de paiement inconnue : date de facture)'
FROM documents WHERE number = 'H1Y-2026-03' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.document_id = documents.id);

-- H1Y-2026-05 · Reskin · 5600 $ HT
INSERT INTO documents (type, number, project_id, status, issue_date, sent_at, title, subtotal_cents, gst_cents, qst_cents, total_cents,
  invoice_mode, notes, terms, public_token, seller, bill_to, created_at)
SELECT 'facture', 'H1Y-2026-05', (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1), 'payee', '2026-03-26', '2026-03-26', 'Reskin', 560000, 28000, 55860, 643860,
  'totalite', (SELECT value FROM settings WHERE key = 'invoice_notes'), (SELECT value FROM settings WHERE key = 'invoice_terms'), lower(hex(randomblob(16))), (SELECT json_object('name', max(CASE key WHEN 'studio_name' THEN value END), 'address_line1', max(CASE key WHEN 'address_line1' THEN value END),
  'address_line2', max(CASE key WHEN 'address_line2' THEN value END), 'city', max(CASE key WHEN 'city' THEN value END),
  'province', max(CASE key WHEN 'province' THEN value END), 'postal_code', max(CASE key WHEN 'postal_code' THEN value END),
  'country', max(CASE key WHEN 'country' THEN value END), 'neq', max(CASE key WHEN 'neq' THEN value END),
  'phone', max(CASE key WHEN 'phone' THEN value END), 'email', max(CASE key WHEN 'email' THEN value END),
  'website', max(CASE key WHEN 'website' THEN value END), 'gst_number', max(CASE key WHEN 'gst_number' THEN value END),
  'qst_number', max(CASE key WHEN 'qst_number' THEN value END)) FROM settings), (SELECT json_object('company', company, 'contact_name', contact_name, 'email', email, 'phone', phone, 'address_line1', address_line1, 'address_line2', address_line2, 'city', city, 'province', province, 'postal_code', postal_code, 'country', country, 'language', language) FROM clients WHERE id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1)), '2026-03-26 12:00:00'
WHERE (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM documents WHERE number = 'H1Y-2026-05');
INSERT INTO document_lines (document_id, position, kind, description, quantity, unit, unit_price_cents, amount_cents, julien_pct)
SELECT id, 0, 'item', 'Reskin', 1, 'forfait', 560000, 560000, 71.428571
FROM documents WHERE number = 'H1Y-2026-05' AND NOT EXISTS (SELECT 1 FROM document_lines l WHERE l.document_id = documents.id);

INSERT INTO payments (document_id, paid_on, amount_cents, note)
SELECT id, '2026-03-26', 643860, 'Import (date de paiement inconnue : date de facture)'
FROM documents WHERE number = 'H1Y-2026-05' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.document_id = documents.id);

-- H1Y-2026-08 · Remplacement des devis 06 et 07 · 2000 $ HT
INSERT INTO documents (type, number, project_id, status, issue_date, sent_at, title, subtotal_cents, gst_cents, qst_cents, total_cents,
  invoice_mode, notes, terms, public_token, seller, bill_to, created_at)
SELECT 'facture', 'H1Y-2026-08', (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1), 'envoyee', '2026-10-04', '2026-10-04', 'Remplacement des devis 06 et 07', 200000, 10000, 19950, 229950,
  'totalite', (SELECT value FROM settings WHERE key = 'invoice_notes'), (SELECT value FROM settings WHERE key = 'invoice_terms'), lower(hex(randomblob(16))), (SELECT json_object('name', max(CASE key WHEN 'studio_name' THEN value END), 'address_line1', max(CASE key WHEN 'address_line1' THEN value END),
  'address_line2', max(CASE key WHEN 'address_line2' THEN value END), 'city', max(CASE key WHEN 'city' THEN value END),
  'province', max(CASE key WHEN 'province' THEN value END), 'postal_code', max(CASE key WHEN 'postal_code' THEN value END),
  'country', max(CASE key WHEN 'country' THEN value END), 'neq', max(CASE key WHEN 'neq' THEN value END),
  'phone', max(CASE key WHEN 'phone' THEN value END), 'email', max(CASE key WHEN 'email' THEN value END),
  'website', max(CASE key WHEN 'website' THEN value END), 'gst_number', max(CASE key WHEN 'gst_number' THEN value END),
  'qst_number', max(CASE key WHEN 'qst_number' THEN value END)) FROM settings), (SELECT json_object('company', company, 'contact_name', contact_name, 'email', email, 'phone', phone, 'address_line1', address_line1, 'address_line2', address_line2, 'city', city, 'province', province, 'postal_code', postal_code, 'country', country, 'language', language) FROM clients WHERE id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1)), '2026-10-04 12:00:00'
WHERE (SELECT id FROM projects WHERE client_id = (SELECT id FROM clients WHERE lower(replace(replace(company, 'é', 'e'), ' et ', ' & ')) LIKE 'romeo%' ORDER BY id LIMIT 1) AND name = 'Mandats 2026 (import Wave)' LIMIT 1) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM documents WHERE number = 'H1Y-2026-08');
INSERT INTO document_lines (document_id, position, kind, description, quantity, unit, unit_price_cents, amount_cents, julien_pct)
SELECT id, 0, 'item', 'Remplacement des devis 06 et 07', 1, 'forfait', 200000, 200000, 50
FROM documents WHERE number = 'H1Y-2026-08' AND NOT EXISTS (SELECT 1 FROM document_lines l WHERE l.document_id = documents.id);

-- Pigiste sur la facture Slab : 3 800 $ à Quentin Castellano.
INSERT INTO planned_costs (line_id, collaborator_id, amount_cents, note)
SELECT l.id, (SELECT id FROM collaborators WHERE lower(name) = 'quentin castellano' LIMIT 1), 380000, 'Part pigiste'
FROM document_lines l JOIN documents d ON d.id = l.document_id
WHERE d.number = 'H1Y-2026-00' AND NOT EXISTS (SELECT 1 FROM planned_costs p WHERE p.line_id = l.id);

-- La prochaine facture 2026 du portail sera au minimum H1Y-2026-09.
INSERT INTO doc_counters (type, year, value) VALUES ('facture', 2026, 8)
  ON CONFLICT(type, year) DO UPDATE SET value = max(value, 8);
