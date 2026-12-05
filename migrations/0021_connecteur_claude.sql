-- Connecteur Claude (MCP) : serveur d'autorisation OAuth 2.1 minimal.
-- Les jetons d'accès de Claude sont des sessions de type « mcp » (même table que les connexions web).

ALTER TABLE sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'web';
ALTER TABLE sessions ADD COLUMN client_id TEXT;

-- Clients OAuth enregistrés dynamiquement (l'app Claude s'enregistre elle-même).
CREATE TABLE oauth_clients (
  client_id      TEXT PRIMARY KEY,
  client_secret  TEXT,
  client_name    TEXT,
  redirect_uris  TEXT NOT NULL,          -- JSON
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Codes d'autorisation (usage unique, 10 minutes, PKCE S256).
CREATE TABLE oauth_codes (
  code            TEXT PRIMARY KEY,
  client_id       TEXT NOT NULL REFERENCES oauth_clients(client_id),
  user_id         INTEGER NOT NULL REFERENCES users(id),
  redirect_uri    TEXT NOT NULL,
  code_challenge  TEXT NOT NULL,
  expires_at      TEXT NOT NULL
);

-- Jetons de renouvellement (rotation à chaque usage).
CREATE TABLE oauth_refresh_tokens (
  token       TEXT PRIMARY KEY,
  client_id   TEXT NOT NULL REFERENCES oauth_clients(client_id),
  user_id     INTEGER NOT NULL REFERENCES users(id),
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_refresh_user ON oauth_refresh_tokens(user_id);

-- Liens de dépôt d'un reçu (envoyés par Claude après la création d'une dépense) : 30 minutes, sans connexion.
CREATE TABLE upload_links (
  token       TEXT PRIMARY KEY,
  expense_id  INTEGER NOT NULL REFERENCES expenses(id),
  user_id     INTEGER NOT NULL REFERENCES users(id),
  expires_at  TEXT NOT NULL
);
