import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import { getCookie, setCookie } from 'hono/cookie'
import type { AppEnv } from './types'
import { randomToken, sessionUser } from './auth'

/* ------------------------------------------------------------------ */
/* Serveur d'autorisation OAuth 2.1 pour le connecteur Claude (MCP)    */
/* Découverte, enregistrement dynamique, autorisation (PKCE), jetons   */
/* ------------------------------------------------------------------ */

const ACCESS_HOURS = 8
const REFRESH_DAYS = 90
const CSRF_COOKIE = 'h1y_consent'

/** Adresses de retour acceptées : l'app Claude (web, bureau, mobile) et les outils en local. */
function allowedRedirect(uri: string) {
  try {
    const u = new URL(uri)
    if (u.protocol === 'https:' && ['claude.ai', 'claude.com'].includes(u.hostname)) return true
    if (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)) return true
    return false
  } catch {
    return false
  }
}

const origin = (c: Context) => new URL(c.req.url).origin
const iso = (ms: number) => new Date(Date.now() + ms).toISOString()

async function sha256b64url(text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)

export const oauth = new Hono<AppEnv>()

oauth.use('/.well-known/*', cors())
oauth.use('/oauth/register', cors())
oauth.use('/oauth/token', cors())

/* ---------- Découverte ---------- */

const protectedResource = (c: Context) =>
  c.json({
    resource: `${origin(c)}/mcp`,
    authorization_servers: [origin(c)],
    bearer_methods_supported: ['header'],
    resource_name: 'Portail H1Y',
  })
oauth.get('/.well-known/oauth-protected-resource', protectedResource)
oauth.get('/.well-known/oauth-protected-resource/mcp', protectedResource)

const authServer = (c: Context) => {
  const o = origin(c)
  return c.json({
    issuer: o,
    authorization_endpoint: `${o}/oauth/authorize`,
    token_endpoint: `${o}/oauth/token`,
    registration_endpoint: `${o}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    scopes_supported: ['portail'],
  })
}
oauth.get('/.well-known/oauth-authorization-server', authServer)
oauth.get('/.well-known/oauth-authorization-server/mcp', authServer)
oauth.get('/.well-known/openid-configuration', authServer)

/* ---------- Enregistrement dynamique (RFC 7591) ---------- */

oauth.post('/oauth/register', async (c) => {
  const body = await c.req.json<{ redirect_uris?: string[]; client_name?: string; token_endpoint_auth_method?: string }>().catch(() => null)
  const uris = body?.redirect_uris
  if (!Array.isArray(uris) || !uris.length) return c.json({ error: 'invalid_redirect_uri', error_description: 'redirect_uris requis' }, 400)
  if (!uris.every((u) => typeof u === 'string' && allowedRedirect(u)))
    return c.json({ error: 'invalid_redirect_uri', error_description: 'Adresse de retour non autorisée' }, 400)
  const method = body?.token_endpoint_auth_method ?? 'none'
  const confidential = method === 'client_secret_post' || method === 'client_secret_basic'
  const clientId = `claude-${randomToken(12)}`
  const secret = confidential ? randomToken(32) : null
  const name = String(body?.client_name ?? 'Claude').slice(0, 100)
  await c.env.DB.prepare('INSERT INTO oauth_clients (client_id, client_secret, client_name, redirect_uris) VALUES (?, ?, ?, ?)')
    .bind(clientId, secret, name, JSON.stringify(uris))
    .run()
  return c.json(
    {
      client_id: clientId,
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: confidential ? method : 'none',
    },
    201,
  )
})

/* ---------- Autorisation ---------- */

type AuthParams = { client_id: string; redirect_uri: string; state: string; code_challenge: string }

async function checkParams(c: Context<AppEnv>, p: Record<string, string | undefined>) {
  const client = p.client_id
    ? await c.env.DB.prepare('SELECT client_id, client_name, redirect_uris FROM oauth_clients WHERE client_id = ?')
        .bind(p.client_id)
        .first<{ client_id: string; client_name: string; redirect_uris: string }>()
    : null
  if (!client) return { fatal: 'Application inconnue. Supprime le connecteur dans Claude et ajoute-le de nouveau.' }
  if (!p.redirect_uri || !(JSON.parse(client.redirect_uris) as string[]).includes(p.redirect_uri))
    return { fatal: 'Adresse de retour invalide.' }
  if (p.response_type !== 'code') return { redirectError: 'unsupported_response_type' }
  if (!p.code_challenge || (p.code_challenge_method ?? 'S256') !== 'S256') return { redirectError: 'invalid_request' }
  return { client, params: { client_id: client.client_id, redirect_uri: p.redirect_uri, state: p.state ?? '', code_challenge: p.code_challenge } as AuthParams }
}

function backTo(redirectUri: string, values: Record<string, string>) {
  const u = new URL(redirectUri)
  for (const [k, v] of Object.entries(values)) if (v) u.searchParams.set(k, v)
  return u.toString()
}

const page = (title: string, body: string) => `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  *{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fafafa;
  font:16px/1.5 Inter,system-ui,-apple-system,sans-serif;color:#0a0a0a;padding:24px}
  .card{background:#fff;border:1px solid #e5e5e5;border-radius:14px;padding:32px;max-width:420px;width:100%}
  h1{font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.6px;margin:0 0 8px}
  p{color:#737373;margin:0 0 16px;font-size:14px;line-height:20px}ul{margin:0 0 24px;padding-left:20px;font-size:14px;line-height:22px}
  .row{display:flex;gap:8px}button{font:inherit;font-size:14px;font-weight:500;height:36px;padding:0 16px;border-radius:8px;cursor:pointer}
  .primary{background:#171717;color:#fafafa;border:0}.ghost{background:#fff;border:1px solid #e5e5e5;color:#0a0a0a}
  .logo{font-weight:600;font-size:16px;margin-bottom:24px}
</style></head><body><div class="card"><div class="logo">Studio H1Y</div>${body}</div></body></html>`

oauth.get('/oauth/authorize', async (c) => {
  const q = c.req.query()
  const r = await checkParams(c, q)
  if (r.fatal) return c.html(page('Connexion impossible', `<h1>Connexion impossible</h1><p>${esc(r.fatal)}</p>`), 400)
  if (r.redirectError) return c.redirect(backTo(q.redirect_uri!, { error: r.redirectError, state: q.state ?? '' }))

  const user = await sessionUser(c.env.DB, getCookie(c, 'h1y_session'))
  if (!user) {
    const self = new URL(c.req.url)
    return c.redirect(`/api/auth/login?next=${encodeURIComponent(self.pathname + self.search)}`)
  }

  const csrf = randomToken(16)
  setCookie(c, CSRF_COOKIE, csrf, { httpOnly: true, secure: true, sameSite: 'Strict', path: '/oauth', maxAge: 600 })
  const p = r.params!
  const hidden = Object.entries({ ...p, csrf })
    .map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`)
    .join('')
  return c.html(
    page(
      'Autoriser Claude',
      `<h1>Autoriser Claude</h1>
       <p>Claude demande l'accès au portail en ton nom (<strong>${esc(user.name)}</strong>).</p>
       <ul>
         <li>Lire les clients, projets, devis, factures, dépenses et rapports</li>
         <li>Créer des dépenses et des factures de pigistes</li>
         <li>Préparer des devis et factures en brouillon, enregistrer des paiements</li>
       </ul>
       <p>Claude ne peut rien supprimer ni rien envoyer à un client.</p>
       <form method="post" action="/oauth/authorize">${hidden}
         <div class="row">
           <button class="primary" name="decision" value="allow" type="submit">Autoriser</button>
           <button class="ghost" name="decision" value="deny" type="submit">Refuser</button>
         </div>
       </form>`,
    ),
  )
})

oauth.post('/oauth/authorize', async (c) => {
  const form = Object.fromEntries(Object.entries(await c.req.parseBody()).map(([k, v]) => [k, String(v)]))
  const csrf = getCookie(c, CSRF_COOKIE)
  if (!csrf || form.csrf !== csrf) return c.html(page('Lien expiré', '<h1>Lien expiré</h1><p>Recommence la connexion depuis Claude.</p>'), 400)
  const r = await checkParams(c, { ...form, response_type: 'code', code_challenge_method: 'S256' })
  if (r.fatal) return c.html(page('Connexion impossible', `<h1>Connexion impossible</h1><p>${esc(r.fatal)}</p>`), 400)
  const p = r.params!
  if (form.decision !== 'allow') return c.redirect(backTo(p.redirect_uri, { error: 'access_denied', state: p.state }))

  const user = await sessionUser(c.env.DB, getCookie(c, 'h1y_session'))
  if (!user) return c.html(page('Session expirée', '<h1>Session expirée</h1><p>Recommence la connexion depuis Claude.</p>'), 401)

  const code = randomToken(32)
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM oauth_codes WHERE expires_at < ?').bind(new Date().toISOString()),
    c.env.DB.prepare('INSERT INTO oauth_codes (code, client_id, user_id, redirect_uri, code_challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(code, p.client_id, user.id, p.redirect_uri, p.code_challenge, iso(600_000)),
  ])
  return c.redirect(backTo(p.redirect_uri, { code, state: p.state }))
})

/* ---------- Jetons ---------- */

const tokenError = (c: Context, error: string, description?: string, status: 400 | 401 = 400) =>
  c.json({ error, ...(description ? { error_description: description } : {}) }, status, { 'Cache-Control': 'no-store' })

async function issueTokens(db: D1Database, clientId: string, userId: number) {
  const access = randomToken(32)
  const refresh = randomToken(32)
  const now = new Date().toISOString()
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    db.prepare('DELETE FROM oauth_refresh_tokens WHERE expires_at < ?').bind(now),
    db.prepare("INSERT INTO sessions (token, user_id, expires_at, kind, client_id) VALUES (?, ?, ?, 'mcp', ?)")
      .bind(access, userId, iso(ACCESS_HOURS * 3600_000), clientId),
    db.prepare('INSERT INTO oauth_refresh_tokens (token, client_id, user_id, expires_at) VALUES (?, ?, ?, ?)')
      .bind(refresh, clientId, userId, iso(REFRESH_DAYS * 86400_000)),
  ])
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_HOURS * 3600, refresh_token: refresh, scope: 'portail' }
}

oauth.post('/oauth/token', async (c) => {
  const form = Object.fromEntries(Object.entries(await c.req.parseBody()).map(([k, v]) => [k, String(v)]))

  // Identification du client : public (client_id seul) ou avec secret (formulaire ou Basic).
  let clientId = form.client_id
  let secret = form.client_secret
  const basic = c.req.header('authorization')
  if (basic?.startsWith('Basic ')) {
    const [id, sec] = atob(basic.slice(6)).split(':').map(decodeURIComponent)
    clientId = id
    secret = sec
  }
  const client = clientId
    ? await c.env.DB.prepare('SELECT client_id, client_secret FROM oauth_clients WHERE client_id = ?')
        .bind(clientId)
        .first<{ client_id: string; client_secret: string | null }>()
    : null
  if (!client) return tokenError(c, 'invalid_client', undefined, 401)
  if (client.client_secret && client.client_secret !== secret) return tokenError(c, 'invalid_client', undefined, 401)

  if (form.grant_type === 'authorization_code') {
    const row = await c.env.DB.prepare('DELETE FROM oauth_codes WHERE code = ? RETURNING *')
      .bind(form.code ?? '')
      .first<{ client_id: string; user_id: number; redirect_uri: string; code_challenge: string; expires_at: string }>()
    if (!row || row.client_id !== client.client_id || row.expires_at < new Date().toISOString()) return tokenError(c, 'invalid_grant')
    if (form.redirect_uri && form.redirect_uri !== row.redirect_uri) return tokenError(c, 'invalid_grant')
    if (!form.code_verifier || (await sha256b64url(form.code_verifier)) !== row.code_challenge)
      return tokenError(c, 'invalid_grant', 'PKCE invalide')
    return c.json(await issueTokens(c.env.DB, client.client_id, row.user_id), 200, { 'Cache-Control': 'no-store' })
  }

  if (form.grant_type === 'refresh_token') {
    const row = await c.env.DB.prepare('DELETE FROM oauth_refresh_tokens WHERE token = ? RETURNING *')
      .bind(form.refresh_token ?? '')
      .first<{ client_id: string; user_id: number; expires_at: string }>()
    if (!row || row.client_id !== client.client_id || row.expires_at < new Date().toISOString()) return tokenError(c, 'invalid_grant')
    return c.json(await issueTokens(c.env.DB, client.client_id, row.user_id), 200, { 'Cache-Control': 'no-store' })
  }

  return tokenError(c, 'unsupported_grant_type')
})
