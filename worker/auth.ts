import { Hono, type MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { AppEnv } from './types'
import { DRIVE_SCOPE, DRIVE_STATE_PREFIX, saveDriveGrant } from './drive'

const SESSION_COOKIE = 'h1y_session'
const STATE_COOKIE = 'h1y_oauth_state'
const NEXT_COOKIE = 'h1y_next'
const SESSION_DAYS = 30

function randomToken(bytes = 32) {
  const buf = crypto.getRandomValues(new Uint8Array(bytes))
  return btoa(String.fromCharCode(...buf)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function callbackUrl(reqUrl: string) {
  return new URL('/api/auth/callback', reqUrl).toString()
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
  const json = atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '='))
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(json, (ch) => ch.charCodeAt(0))))
}

export { randomToken }

export const auth = new Hono<AppEnv>()

/** Seules les pages internes d'autorisation (connecteur Claude) servent de retour après connexion. */
const safeNext = (v: string | undefined) => (v && v.startsWith('/oauth/authorize?') ? v : null)

auth.get('/login', (c) => {
  const state = randomToken(16)
  setCookie(c, STATE_COOKIE, state, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/api/auth', maxAge: 600 })
  const next = safeNext(c.req.query('next'))
  if (next) setCookie(c, NEXT_COOKIE, next, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/api/auth', maxAge: 600 })
  else deleteCookie(c, NEXT_COOKIE, { path: '/api/auth' })
  const params = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID,
    redirect_uri: callbackUrl(c.req.url),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  })
  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`)
})

/** Connexion Google Drive du studio (depuis Paramètres) : même redirection que la connexion. */
auth.get('/drive', async (c) => {
  const user = await sessionUser(c.env.DB, getCookie(c, SESSION_COOKIE))
  if (!user) return c.redirect('/')
  const state = DRIVE_STATE_PREFIX + randomToken(16)
  setCookie(c, STATE_COOKIE, state, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/api/auth', maxAge: 600 })
  const params = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID,
    redirect_uri: callbackUrl(c.req.url),
    response_type: 'code',
    scope: `openid email ${DRIVE_SCOPE}`,
    access_type: 'offline',
    prompt: 'consent select_account',
    state,
  })
  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`)
})

auth.get('/callback', async (c) => {
  const fail = (reason: string) => c.redirect(`/?erreur=${encodeURIComponent(reason)}`)
  const { code, state, error } = c.req.query()
  const expected = getCookie(c, STATE_COOKIE)
  deleteCookie(c, STATE_COOKIE, { path: '/api/auth' })
  if (error) return fail('annule')
  if (!code || !state || !expected || state !== expected) return fail('etat')

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID,
      client_secret: c.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callbackUrl(c.req.url),
      grant_type: 'authorization_code',
    }),
  })
  if (!res.ok) return fail('google')
  const tokens = await res.json<{ id_token?: string; refresh_token?: string; access_token?: string; expires_in?: number; scope?: string }>()

  // Retour de l'autorisation Google Drive (pas une connexion au portail).
  if (state.startsWith(DRIVE_STATE_PREFIX)) {
    const user = await sessionUser(c.env.DB, getCookie(c, SESSION_COOKIE))
    if (!user) return c.redirect('/')
    if (!tokens.scope?.includes(DRIVE_SCOPE)) return c.redirect('/parametres?drive=refuse')
    const ok = await saveDriveGrant(c.env, user.id, tokens)
    return c.redirect(ok ? '/parametres?drive=choisir' : '/parametres?drive=erreur')
  }

  const { id_token } = tokens
  if (!id_token) return fail('google')

  // Jeton reçu directement de Google par HTTPS : on lit son contenu.
  const claims = decodeJwtPayload(id_token)
  const email = String(claims.email ?? '').toLowerCase()
  if (claims.aud !== c.env.GOOGLE_CLIENT_ID || claims.email_verified !== true || !email) return fail('google')

  const user = await c.env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?').bind(email).first<{ id: number }>()
  if (!user) return fail('non_autorise')

  const token = randomToken()
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString()
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')"),
    c.env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at, kind) VALUES (?, ?, ?, 'web')").bind(token, user.id, expires),
  ])
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_DAYS * 86400,
  })
  const next = safeNext(getCookie(c, NEXT_COOKIE))
  deleteCookie(c, NEXT_COOKIE, { path: '/api/auth' })
  return c.redirect(next ?? '/')
})

auth.post('/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE)
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run()
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
  return c.json({ ok: true })
})

export async function sessionUser(db: D1Database, token: string | undefined) {
  if (!token) return null
  return db
    .prepare('SELECT u.id, u.code, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?')
    .bind(token, new Date().toISOString())
    .first<AppEnv['Variables']['user']>()
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await sessionUser(c.env.DB, getCookie(c, SESSION_COOKIE))
  if (!user) return c.json({ error: 'non_connecte' }, 401)
  c.set('user', user)
  await next()
}
