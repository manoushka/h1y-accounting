-- H1Y-2026-08 : 100 % Manon.
UPDATE document_lines SET julien_pct = 0
WHERE kind = 'item' AND document_id = (SELECT id FROM documents WHERE number = 'H1Y-2026-08');
