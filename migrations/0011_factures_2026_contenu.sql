-- Contenu réel des factures importées (PDF Wave) : lignes détaillées à 100 $/h,
-- vraies dates de facturation, mentions (soumission, devis, remplacement) et client Slab complet.

UPDATE clients SET company = 'Slab Rosemont', address_line1 = '5350, rue Lafond, 2e étage', city = 'Montréal',
  province = 'QC', postal_code = 'H1X 2X2', country = 'Canada'
WHERE lower(company) = 'slab';

-- H1Y-2026-00 : 60 h × 100 $ = 6000.00 $ HT, total 6898.50 $
UPDATE documents SET issue_date = '2026-09-10', sent_at = '2026-09-10', created_at = '2026-09-10 12:00:00', title = 'Reskin rapide',
  subtotal_cents = 600000, gst_cents = 30000, qst_cents = 59850, total_cents = 689850, notes = 'Selon la soumission du 24 novembre 2025.' || char(10) || (SELECT value FROM settings WHERE key = 'invoice_notes'),
  bill_to = (SELECT json_object('company', c.company, 'contact_name', c.contact_name, 'email', c.email, 'phone', c.phone, 'address_line1', c.address_line1,
    'address_line2', c.address_line2, 'city', c.city, 'province', c.province, 'postal_code', c.postal_code, 'country', c.country, 'language', c.language)
    FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = documents.project_id)
WHERE number = 'H1Y-2026-00';
DELETE FROM document_lines WHERE document_id = (SELECT id FROM documents WHERE number = 'H1Y-2026-00');
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-00'), 0, 'item', 'Site internet : design', '– Audit visuel de l''existant (2 h)
– Définition du nouveau design system : couleurs, typo, styles des composants (6 h)
– Refonte légère de la grille et du layout (3 h)
– Création des maquettes clés : homepage et page location (6 h)
– Ajustements, QA design et préparation pour l''intégration (3 h)', 20, 'h', 10000, 200000, 90.909091 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-00') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-00'), 1, 'item', 'Site internet : développement', '– Mise en place du thème enfant et de la structure CSS (4 h)
– Implémentation du nouveau design system : tokens, styles globaux (8 h)
– Refonte de la grille et des layouts principaux (8 h)
– Intégration des nouveaux templates : homepage, location et sections générales (12 h)
– Tests, QA et correctifs responsive (6 h)
– Déploiement et ajustements (2 h)', 40, 'h', 10000, 400000, 90.909091 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-00') IS NOT NULL;

-- H1Y-2026-01 : 4.5 h × 100 $ = 450.00 $ HT, total 517.38 $
UPDATE documents SET issue_date = '2026-01-23', sent_at = '2026-01-23', created_at = '2026-01-23 12:00:00', title = 'Nouveau logo',
  subtotal_cents = 45000, gst_cents = 2250, qst_cents = 4488, total_cents = 51738, notes = 'Selon le devis n° 012502.' || char(10) || (SELECT value FROM settings WHERE key = 'invoice_notes'),
  bill_to = (SELECT json_object('company', c.company, 'contact_name', c.contact_name, 'email', c.email, 'phone', c.phone, 'address_line1', c.address_line1,
    'address_line2', c.address_line2, 'city', c.city, 'province', c.province, 'postal_code', c.postal_code, 'country', c.country, 'language', c.language)
    FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = documents.project_id)
WHERE number = 'H1Y-2026-01';
DELETE FROM document_lines WHERE document_id = (SELECT id FROM documents WHERE number = 'H1Y-2026-01');
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-01'), 0, 'item', 'Site internet : changement de logo', '– Vectorisation du logo (2 h)
– Préparation des logos pour l''intégration (30 min)
– Intégration du logo (30 min)
– Mise en ligne et vérification du bon fonctionnement de la nouvelle version (30 min)
– Trousse logo vectoriel pour vos besoins futurs de communication (1 h)', 4.5, 'h', 10000, 45000, 0 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-01') IS NOT NULL;
UPDATE payments SET amount_cents = 51738 WHERE document_id = (SELECT id FROM documents WHERE number = 'H1Y-2026-01') AND note LIKE 'Import%';

-- H1Y-2026-02 : 8 h × 100 $ = 800.00 $ HT, total 919.80 $
UPDATE documents SET issue_date = '2026-01-30', sent_at = '2026-01-30', created_at = '2026-01-30 12:00:00', title = 'Ajustements rapides',
  subtotal_cents = 80000, gst_cents = 4000, qst_cents = 7980, total_cents = 91980, notes = (SELECT value FROM settings WHERE key = 'invoice_notes'),
  bill_to = (SELECT json_object('company', c.company, 'contact_name', c.contact_name, 'email', c.email, 'phone', c.phone, 'address_line1', c.address_line1,
    'address_line2', c.address_line2, 'city', c.city, 'province', c.province, 'postal_code', c.postal_code, 'country', c.country, 'language', c.language)
    FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = documents.project_id)
WHERE number = 'H1Y-2026-02';
DELETE FROM document_lines WHERE document_id = (SELECT id FROM documents WHERE number = 'H1Y-2026-02');
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-02'), 0, 'item', 'Site internet : section Contenu', '– Changement de couleur background / foreground (2 h)
– Ajout d''une preview vidéo sur la tuile projet (gratuit)', 2, 'h', 10000, 20000, 12.5 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-02') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-02'), 1, 'item', 'Site internet : section Publicité', '– Liste de talents : image de preview projet et vidéo (2 h)
– Suppression de la page culture et déplacement de son contenu : design (1 h), développement (2 h)', 5, 'h', 10000, 50000, 12.5 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-02') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-02'), 2, 'item', 'Déploiement et QA', NULL, 1, 'h', 10000, 10000, 12.5 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-02') IS NOT NULL;

-- H1Y-2026-03 : 14 h × 100 $ = 1400.00 $ HT, total 1609.65 $
UPDATE documents SET issue_date = '2026-02-14', sent_at = '2026-02-14', created_at = '2026-02-14 12:00:00', title = 'Ajout page photo',
  subtotal_cents = 140000, gst_cents = 7000, qst_cents = 13965, total_cents = 160965, notes = (SELECT value FROM settings WHERE key = 'invoice_notes'),
  bill_to = (SELECT json_object('company', c.company, 'contact_name', c.contact_name, 'email', c.email, 'phone', c.phone, 'address_line1', c.address_line1,
    'address_line2', c.address_line2, 'city', c.city, 'province', c.province, 'postal_code', c.postal_code, 'country', c.country, 'language', c.language)
    FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = documents.project_id)
WHERE number = 'H1Y-2026-03';
DELETE FROM document_lines WHERE document_id = (SELECT id FROM documents WHERE number = 'H1Y-2026-03');
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-03'), 0, 'item', 'Site internet : design', '– Création de la page photographie', 6, 'h', 10000, 60000, 42.857143 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-03') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-03'), 1, 'item', 'Site internet : développement', '– Création de la page photographie', 7, 'h', 10000, 70000, 42.857143 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-03') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-03'), 2, 'item', 'Mise en production et QA', NULL, 1, 'h', 10000, 10000, 42.857143 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-03') IS NOT NULL;

-- H1Y-2026-05 : 56 h × 100 $ = 5600.00 $ HT, total 6438.60 $
UPDATE documents SET issue_date = '2026-03-24', sent_at = '2026-03-24', created_at = '2026-03-24 12:00:00', title = 'Reskin',
  subtotal_cents = 560000, gst_cents = 28000, qst_cents = 55860, total_cents = 643860, notes = (SELECT value FROM settings WHERE key = 'invoice_notes'),
  bill_to = (SELECT json_object('company', c.company, 'contact_name', c.contact_name, 'email', c.email, 'phone', c.phone, 'address_line1', c.address_line1,
    'address_line2', c.address_line2, 'city', c.city, 'province', c.province, 'postal_code', c.postal_code, 'country', c.country, 'language', c.language)
    FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = documents.project_id)
WHERE number = 'H1Y-2026-05';
DELETE FROM document_lines WHERE document_id = (SELECT id FROM documents WHERE number = 'H1Y-2026-05');
INSERT INTO document_lines (document_id, position, kind, description, quantity, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-05'), 0, 'section', 'Design', 0, 0, 0, 71.428571 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-05') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-05'), 1, 'item', 'Redesign du site (10 pages)', '– Revoir la grille, les typos et les couleurs
– Ajustement des tuiles projets : production, contenu et photo
– Ajustement de la page talent', 40, 'h', 10000, 400000, 71.428571 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-05') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, quantity, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-05'), 2, 'section', 'Développement', 0, 0, 0, 71.428571 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-05') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-05'), 3, 'item', 'Redesign du site (10 pages)', '– Revoir la grille, les typos et les couleurs
– Ajustement des tuiles projets : production, contenu et photo
– Ajustement de la page talent', 14, 'h', 10000, 140000, 71.428571 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-05') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-05'), 4, 'item', 'Mise en ligne et QA', NULL, 2, 'h', 10000, 20000, 71.428571 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-05') IS NOT NULL;

-- H1Y-2026-08 : 20 h × 100 $ = 2000.00 $ HT, total 2299.50 $
UPDATE documents SET issue_date = '2026-10-26', sent_at = '2026-10-26', created_at = '2026-10-26 12:00:00', title = 'Page talent et modules',
  subtotal_cents = 200000, gst_cents = 10000, qst_cents = 19950, total_cents = 229950, notes = 'Annule et remplace H1Y-2026-06 et H1Y-2026-07.' || char(10) || (SELECT value FROM settings WHERE key = 'invoice_notes'),
  bill_to = (SELECT json_object('company', c.company, 'contact_name', c.contact_name, 'email', c.email, 'phone', c.phone, 'address_line1', c.address_line1,
    'address_line2', c.address_line2, 'city', c.city, 'province', c.province, 'postal_code', c.postal_code, 'country', c.country, 'language', c.language)
    FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = documents.project_id)
WHERE number = 'H1Y-2026-08';
DELETE FROM document_lines WHERE document_id = (SELECT id FROM documents WHERE number = 'H1Y-2026-08');
INSERT INTO document_lines (document_id, position, kind, description, quantity, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-08'), 0, 'section', 'Design', 0, 0, 0, 0 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-08') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-08'), 1, 'item', 'Page talent', '– Retirer la photo du talent
– Biographie en bas de page
– Version mobile', 4, 'h', 10000, 40000, 0 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-08') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-08'), 2, 'item', 'Nouveau module de prix, page projet contenu', '– Mise à jour de l''existant, version mobile et requis de développement
– Images non cliquables', 2, 'h', 10000, 20000, 0 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-08') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, quantity, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-08'), 3, 'section', 'Développement', 0, 0, 0, 0 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-08') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-08'), 4, 'item', 'Page talent', '– Retirer la photo du talent
– Biographie en bas de page
– Version mobile', 3, 'h', 10000, 30000, 0 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-08') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-08'), 5, 'item', 'Nouveau module de prix', '– Utilisable dans la page projet contenu seulement
– Image non cliquable', 4, 'h', 10000, 40000, 0 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-08') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-08'), 6, 'item', 'Revoir le module de photos', '– Photos traduisibles en français et en anglais
– Défilement avec les flèches du clavier', 1, 'h', 10000, 10000, 0 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-08') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-08'), 7, 'item', 'Revoir le module de vidéo', '– Vidéos en lien Vimeo ou Livid', 4, 'h', 10000, 40000, 0 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-08') IS NOT NULL;
INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct) SELECT (SELECT id FROM documents WHERE number = 'H1Y-2026-08'), 8, 'item', 'Mise en ligne et QA', NULL, 2, 'h', 10000, 20000, 0 WHERE (SELECT id FROM documents WHERE number = 'H1Y-2026-08') IS NOT NULL;

-- Pigiste Slab : 3 800 $ à Quentin Castellano (les lignes ont été recréées).
INSERT INTO planned_costs (line_id, collaborator_id, amount_cents, note)
SELECT (SELECT l.id FROM document_lines l JOIN documents d ON d.id = l.document_id WHERE d.number = 'H1Y-2026-00' AND l.kind = 'item' ORDER BY l.position LIMIT 1),
  (SELECT id FROM collaborators WHERE lower(name) = 'quentin castellano' LIMIT 1), 380000, 'Part pigiste (facture entière)'
WHERE EXISTS (SELECT 1 FROM documents WHERE number = 'H1Y-2026-00')
  AND NOT EXISTS (SELECT 1 FROM planned_costs pc JOIN document_lines l ON l.id = pc.line_id JOIN documents d ON d.id = l.document_id WHERE d.number = 'H1Y-2026-00');
