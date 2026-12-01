import { Hono } from 'hono'
import type { AppEnv } from './types'

/* ------------------------------------------------------------------ */
/* Google Drive : une connexion pour le studio, pièces jointes        */
/* ------------------------------------------------------------------ */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
export const DRIVE_STATE_PREFIX = 'drive:'
const FOLDER_MIME = 'application/vnd.google-apps.folder'

type DriveRow = {
  refresh_token: string
  email: string | null
  access_token: string | null
  access_expires_at: number | null
  folder_id: string | null
  folder_name: string | null
}

type Env = AppEnv['Bindings']

/** Appelé par /api/auth/callback quand l'autorisation Drive revient de Google. */
export async function saveDriveGrant(env: Env, userId: number, tokens: { refresh_token?: string; access_token?: string; expires_in?: number; id_token?: string }) {
  if (!tokens.refresh_token) return false
  let email: string | null = null
  if (tokens.id_token) {
    try {
      const part = tokens.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
      email = String(JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '='))).email ?? '') || null
    } catch {
      email = null
    }
  }
  const expires = Date.now() + ((tokens.expires_in ?? 3600) - 60) * 1000
  // Nouvelle connexion : on garde le dossier choisi seulement si c'est le même compte Google.
  await env.DB.prepare(
    `INSERT INTO drive_auth (id, refresh_token, email, connected_by, access_token, access_expires_at)
     VALUES (1, ?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(id) DO UPDATE SET refresh_token = ?1, connected_by = ?3, access_token = ?4, access_expires_at = ?5, connected_at = datetime('now'),
       folder_id = CASE WHEN drive_auth.email IS ?2 THEN drive_auth.folder_id END,
       folder_name = CASE WHEN drive_auth.email IS ?2 THEN drive_auth.folder_name END,
       email = ?2`,
  )
    .bind(tokens.refresh_token, email, userId, tokens.access_token ?? null, expires)
    .run()
  await env.DB.prepare('DELETE FROM drive_folders').run()
  return true
}

async function getRow(db: D1Database) {
  return db.prepare('SELECT * FROM drive_auth WHERE id = 1').first<DriveRow>()
}

/** Jeton d'accès valide (rafraîchi au besoin). */
async function accessToken(env: Env): Promise<string> {
  const row = await getRow(env.DB)
  if (!row) throw new DriveError('Google Drive n’est pas connecté (Paramètres).')
  if (row.access_token && row.access_expires_at && row.access_expires_at > Date.now()) return row.access_token
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: row.refresh_token,
      grant_type: 'refresh_token',
    }),
  })
  if (!res.ok) throw new DriveError('La connexion Google Drive a expiré : reconnecte-la dans Paramètres.')
  const t = await res.json<{ access_token: string; expires_in: number }>()
  await env.DB.prepare('UPDATE drive_auth SET access_token = ?, access_expires_at = ? WHERE id = 1')
    .bind(t.access_token, Date.now() + (t.expires_in - 60) * 1000)
    .run()
  return t.access_token
}

class DriveError extends Error {}

async function driveFetch(env: Env, url: string, init: RequestInit = {}) {
  const token = await accessToken(env)
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}` } })
  if (!res.ok) {
    const body = await res.text()
    if (res.status === 404 || res.status === 403) throw new DriveError('Dossier Drive introuvable ou inaccessible : choisis-le de nouveau dans Paramètres.')
    throw new DriveError(`Google Drive a refusé la demande (${res.status}). ${body.slice(0, 120)}`)
  }
  return res
}

/** Trouve ou crée « Dépenses/2026 » sous le dossier du studio. */
async function ensureFolder(env: Env, path: string[]): Promise<string> {
  const row = await getRow(env.DB)
  if (!row?.folder_id) throw new DriveError('Choisis d’abord le dossier Google Drive du studio (Paramètres).')
  let parent = row.folder_id
  for (let i = 0; i < path.length; i++) {
    const key = path.slice(0, i + 1).join('/')
    const cached = await env.DB.prepare('SELECT folder_id FROM drive_folders WHERE path = ?').bind(key).first<{ folder_id: string }>()
    if (cached) {
      parent = cached.folder_id
      continue
    }
    const res = await driveFetch(env, 'https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: path[i], mimeType: FOLDER_MIME, parents: [parent] }),
    })
    const { id } = await res.json<{ id: string }>()
    await env.DB.prepare('INSERT OR REPLACE INTO drive_folders (path, folder_id) VALUES (?, ?)').bind(key, id).run()
    parent = id
  }
  return parent
}

/** Téléverse un fichier dans le Drive du studio. */
export async function uploadToDrive(env: Env, file: File, name: string, path: string[]) {
  const parent = await ensureFolder(env, path)
  const boundary = `h1y${crypto.randomUUID()}`
  const meta = JSON.stringify({ name, parents: [parent] })
  const head = new TextEncoder().encode(
    `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: ${file.type || 'application/octet-stream'}\r\n\r\n`,
  )
  const tail = new TextEncoder().encode(`\r\n--${boundary}--`)
  const body = new Blob([head, await file.arrayBuffer(), tail])
  const res = await driveFetch(env, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true', {
    method: 'POST',
    headers: { 'content-type': `multipart/related; boundary=${boundary}` },
    body,
  })
  return res.json<{ id: string; name: string; webViewLink: string }>()
}

/** Met un fichier à la corbeille (sans erreur s'il a déjà disparu). */
export async function trashOnDrive(env: Env, fileId: string) {
  try {
    await driveFetch(env, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    })
  } catch {
    /* déjà supprimé ou inaccessible : on détache quand même */
  }
}

export const isDriveError = (e: unknown): e is Error => e instanceof DriveError

/* ---------- Routes ---------- */

export const drive = new Hono<AppEnv>()

drive.get('/status', async (c) => {
  const row = await getRow(c.env.DB)
  return c.json({
    connected: !!row,
    email: row?.email ?? null,
    folder_id: row?.folder_id ?? null,
    folder_name: row?.folder_name ?? null,
    api_key: c.env.GOOGLE_API_KEY ?? null,
    app_id: c.env.GOOGLE_CLIENT_ID.split('-')[0],
  })
})

/** Jeton court pour le sélecteur de dossier (navigateur). */
drive.get('/token', async (c) => {
  try {
    return c.json({ access_token: await accessToken(c.env) })
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400)
  }
})

drive.put('/folder', async (c) => {
  const { id, name } = await c.req.json<{ id?: string; name?: string }>()
  if (!id) return c.json({ error: 'Dossier requis' }, 400)
  const res = await c.env.DB.prepare('UPDATE drive_auth SET folder_id = ?, folder_name = ? WHERE id = 1').bind(id, name ?? null).run()
  if (!res.meta.changes) return c.json({ error: 'Connecte d’abord Google Drive.' }, 400)
  await c.env.DB.prepare('DELETE FROM drive_folders').run()
  return c.json({ ok: true })
})

drive.delete('/', async (c) => {
  const row = await getRow(c.env.DB)
  if (row) {
    // Révoque l'accès chez Google (best effort).
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(row.refresh_token)}`, { method: 'POST' }).catch(() => null)
  }
  await c.env.DB.batch([c.env.DB.prepare('DELETE FROM drive_auth'), c.env.DB.prepare('DELETE FROM drive_folders')])
  return c.json({ ok: true })
})
