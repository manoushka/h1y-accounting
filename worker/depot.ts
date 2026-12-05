import { Hono } from 'hono'
import type { AppEnv } from './types'
import { attachExpenseFile } from './expenses'
import { randomToken } from './auth'

/* ------------------------------------------------------------------ */
/* Dépôt d'un reçu par lien (envoyé par Claude après une dépense)      */
/* Lien valable 30 minutes, sans connexion, pour une seule dépense.    */
/* ------------------------------------------------------------------ */

const LINK_MINUTES = 30

export async function createUploadLink(db: D1Database, expenseId: number, userId: number) {
  const token = randomToken(24)
  const now = new Date()
  await db.batch([
    db.prepare('DELETE FROM upload_links WHERE expires_at < ?').bind(now.toISOString()),
    db.prepare('INSERT INTO upload_links (token, expense_id, user_id, expires_at) VALUES (?, ?, ?, ?)')
      .bind(token, expenseId, userId, new Date(now.getTime() + LINK_MINUTES * 60_000).toISOString()),
  ])
  return token
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
const money = (cents: number) => `${(cents / 100).toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`

const page = (body: string) => `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Déposer un reçu</title>
<style>
  *{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fafafa;
  font:16px/1.5 Inter,system-ui,-apple-system,sans-serif;color:#0a0a0a;padding:16px}
  .card{background:#fff;border:1px solid #e5e5e5;border-radius:14px;padding:24px;max-width:420px;width:100%}
  .logo{font-weight:600;margin-bottom:20px}h1{font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.6px;margin:0 0 4px}
  p{color:#737373;margin:0 0 20px;font-size:14px;line-height:20px}
  .sum{border:1px solid #e5e5e5;border-radius:10px;padding:12px 16px;margin-bottom:20px;font-size:14px;line-height:20px}
  .sum b{font-weight:600}.muted{color:#737373}
  label.pick{display:flex;align-items:center;justify-content:center;height:44px;border:1px dashed #d4d4d4;border-radius:10px;font-size:14px;cursor:pointer;margin-bottom:12px}
  input[type=file]{display:none}
  button{width:100%;height:44px;border:0;border-radius:8px;background:#171717;color:#fafafa;font:inherit;font-size:14px;font-weight:500}
  button:disabled{opacity:.5}.ok{color:#047857;font-weight:600}
</style></head><body><div class="card"><div class="logo">Studio H1Y</div>${body}</div></body></html>`

async function load(db: D1Database, token: string) {
  return db
    .prepare(
      `SELECT l.expense_id, l.expires_at, e.type, e.date, e.vendor, e.total_cents, e.file_name, col.name AS collaborator_name
       FROM upload_links l JOIN expenses e ON e.id = l.expense_id LEFT JOIN collaborators col ON col.id = e.collaborator_id
       WHERE l.token = ? AND l.expires_at > ?`,
    )
    .bind(token, new Date().toISOString())
    .first<{ expense_id: number; type: string; date: string; vendor: string | null; total_cents: number; file_name: string | null; collaborator_name: string | null }>()
}

const expired = () =>
  page('<h1>Lien expiré</h1><p>Ce lien de dépôt n’est plus valide. Joins le reçu depuis le portail (Dépenses → Joindre des reçus).</p>')

export const depot = new Hono<AppEnv>()

depot.get('/:token', async (c) => {
  const e = await load(c.env.DB, c.req.param('token'))
  if (!e) return c.html(expired(), 410)
  const who = e.type === 'pigiste' ? e.collaborator_name : e.type === 'kilometrage' ? 'Kilométrage' : e.vendor
  return c.html(
    page(`<h1>Déposer le reçu</h1>
      <p>Il sera rangé dans le Drive du studio et attaché à cette dépense.</p>
      <div class="sum"><b>${esc(String(who ?? 'Dépense'))}</b><br><span class="muted">${esc(e.date)} · ${money(e.total_cents)}</span>
      ${e.file_name ? `<br><span class="muted">Reçu actuel : ${esc(e.file_name)} (sera remplacé)</span>` : ''}</div>
      <form method="post" enctype="multipart/form-data">
        <input type="file" id="f" name="file" accept="image/*,application/pdf" required
          onchange="var n=this.files[0];document.getElementById('pick').textContent=n?n.name:'Prendre une photo ou choisir un fichier';document.getElementById('go').disabled=!n">
        <label class="pick" id="pick" for="f">Prendre une photo ou choisir un fichier</label>
        <button id="go" type="submit" disabled onclick="this.textContent='Envoi…'">Envoyer le reçu</button>
      </form>`),
  )
})

depot.post('/:token', async (c) => {
  const e = await load(c.env.DB, c.req.param('token'))
  if (!e) return c.html(expired(), 410)
  const form = await c.req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) return c.html(page('<h1>Aucun fichier</h1><p>Reviens en arrière et choisis une photo ou un PDF.</p>'), 400)
  const r = await attachExpenseFile(c.env, e.expense_id, file)
  if ('error' in r) return c.html(page(`<h1>Envoi impossible</h1><p>${esc(String(r.error))}</p>`), r.status)
  return c.html(page(`<h1 class="ok">Reçu ajouté</h1><p>${esc(r.file_name)}</p><p>Tu peux fermer cette page.</p>`))
})
