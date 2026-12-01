-- Connexion Google Drive (une seule pour le studio) : pièces jointes des dépenses.
CREATE TABLE drive_auth (
  id                 INTEGER PRIMARY KEY CHECK (id = 1),
  refresh_token      TEXT NOT NULL,
  email              TEXT,
  connected_by       INTEGER REFERENCES users(id),
  connected_at       TEXT NOT NULL DEFAULT (datetime('now')),
  access_token       TEXT,
  access_expires_at  INTEGER,
  folder_id          TEXT,
  folder_name        TEXT
);
-- Sous-dossiers créés par le portail (ex. « Dépenses/2026 »).
CREATE TABLE drive_folders (
  path       TEXT PRIMARY KEY,
  folder_id  TEXT NOT NULL
);
