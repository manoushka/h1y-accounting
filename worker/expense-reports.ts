import { Hono } from 'hono'
import type { AppEnv } from './types'
import { trashOnDrive } from './drive'

/* ------------------------------------------------------------------ */
/* Notes de frais : dépenses payées de sa poche par un associé        */
/* Brouillon → soumise → approuvée (par l'autre associé) → remboursée */
/* ------------------------------------------------------------------ */

const today = () => new Date().toISOString().slice(0, 10)
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

const totalsSql = `
  (SELECT COALESCE(sum(subtotal_cents), 0) FROM expenses e WHERE e.expense_report_id = r.id) AS subtotal_cents,
  (SELECT COALESCE(sum(gst_cents), 0) FROM expenses e WHERE e.expense_report_id = r.id) AS gst_cents,
  (SELECT COALESCE(sum(qst_cents), 0) FROM expenses e WHERE e.expense_report_id = r.id) AS qst_cents,
  (SELECT COALESCE(sum(tip_cents), 0) FROM expenses e WHERE e.expense_report_id = r.id) AS tip_cents,
  (SELECT COALESCE(sum(total_cents), 0) FROM expenses e WHERE e.expense_report_id = r.id) AS total_cents,
  (SELECT count(*) FROM expenses e WHERE e.expense_report_id = r.id) AS expense_count,
  (SELECT min(date) FROM expenses e WHERE e.expense_report_id = r.id) AS first_date,
  (SELECT max(date) FROM expenses e WHERE e.expense_report_id = r.id) AS last_date`

const select = `
  SELECT r.*, u.name AS user_name, u.code AS user_code, a.name AS approved_by_name, ${totalsSql}
  FROM expense_reports r
  JOIN users u ON u.id = r.user_id
  LEFT JOIN users a ON a.id = r.approved_by`

export const expenseReports = new Hono<AppEnv>()

expenseReports.get('/', async (c) => {
  const q = c.req.query()
  const { results } = await c.env.DB.prepare(
    `${select}
     WHERE (?1 IS NULL OR substr(r.created_at, 1, 4) = ?1 OR substr(COALESCE(r.period_end, r.created_at), 1, 4) = ?1)
       AND (?2 IS NULL OR r.user_id = ?2)
       AND (?3 IS NULL OR r.status = ?3)
     ORDER BY r.created_at DESC, r.id DESC`,
  )
    .bind(q.year || null, q.user_id ? Number(q.user_id) : null, q.status || null)
    .all()
  return c.json(results)
})

expenseReports.get('/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'))
  const report = await c.env.DB.prepare(`${select} WHERE r.id = ?`).bind(id).first()
  if (!report) return c.json({ error: 'Introuvable' }, 404)
  const { results: expenses } = await c.env.DB.prepare(
    `SELECT e.*, cat.name AS category_name, p.name AS project_name, cl.company AS client_company
     FROM expenses e
     LEFT JOIN expense_categories cat ON cat.id = e.category_id
     LEFT JOIN projects p ON p.id = e.project_id
     LEFT JOIN clients cl ON cl.id = p.client_id
     WHERE e.expense_report_id = ? ORDER BY e.date, e.id`,
  )
    .bind(id)
    .all()
  return c.json({ ...report, expenses })
})

async function nextNumber(db: D1Database) {
  // Séquence continue (pas de remise à zéro annuelle) : H1Y-NF-0001.
  await db.prepare("INSERT INTO doc_counters (type, year, value) VALUES ('note_frais', 0, 0) ON CONFLICT(type, year) DO NOTHING").run()
  const row = await db
    .prepare("UPDATE doc_counters SET value = value + 1 WHERE type = 'note_frais' AND year = 0 RETURNING value")
    .first<{ value: number }>()
  return `H1Y-NF-${String(row!.value).padStart(4, '0')}`
}

expenseReports.post('/', async (c) => {
  const body = await c.req.json<{ title?: string; user_id?: number }>()
  const me = c.get('user')
  const userId = Number(body.user_id) || me.id
  const user = await c.env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first()
  if (!user) return c.json({ error: 'Associé inconnu' }, 400)
  const number = await nextNumber(c.env.DB)
  const row = await c.env.DB.prepare('INSERT INTO expense_reports (number, user_id, title) VALUES (?, ?, ?) RETURNING id')
    .bind(number, userId, body.title?.trim() || null)
    .first<{ id: number }>()
  return c.json({ id: row!.id, number }, 201)
})

expenseReports.patch('/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'))
  const body = await c.req.json<{ title?: string; user_id?: number }>()
  const r = await c.env.DB.prepare('SELECT status FROM expense_reports WHERE id = ?').bind(id).first<{ status: string }>()
  if (!r) return c.json({ error: 'Introuvable' }, 404)
  if (r.status !== 'brouillon') return c.json({ error: 'Seule une note en brouillon se modifie.' }, 400)
  if ('title' in body) await c.env.DB.prepare('UPDATE expense_reports SET title = ? WHERE id = ?').bind(body.title?.trim() || null, id).run()
  if (body.user_id) {
    const u = await c.env.DB.prepare('SELECT code FROM users WHERE id = ?').bind(Number(body.user_id)).first<{ code: string }>()
    if (!u) return c.json({ error: 'Associé inconnu' }, 400)
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE expense_reports SET user_id = ? WHERE id = ?').bind(Number(body.user_id), id),
      c.env.DB.prepare('UPDATE expenses SET paid_with = ? WHERE expense_report_id = ?').bind(u.code, id),
    ])
  }
  return c.json({ ok: true })
})

/** Changement d'étape. */
expenseReports.post('/:id{[0-9]+}/status', async (c) => {
  const id = Number(c.req.param('id'))
  const me = c.get('user')
  const body = await c.req.json<{ action: string; date?: string; method?: string; amount_cents?: number }>()
  const r = await c.env.DB.prepare(`${select} WHERE r.id = ?`).bind(id).first<{
    status: string
    user_id: number
    total_cents: number
    expense_count: number
  }>()
  if (!r) return c.json({ error: 'Introuvable' }, 404)
  const db = c.env.DB
  const setExpenses = (status: string) => db.prepare('UPDATE expenses SET reimbursement_status = ? WHERE expense_report_id = ?').bind(status, id)

  switch (body.action) {
    case 'soumettre':
      if (r.status !== 'brouillon') return c.json({ error: 'Déjà soumise.' }, 400)
      if (!r.expense_count) return c.json({ error: 'Ajoute au moins une dépense.' }, 400)
      await db
        .prepare(
          `UPDATE expense_reports SET status = 'soumise',
             period_start = (SELECT min(date) FROM expenses WHERE expense_report_id = ?1),
             period_end = (SELECT max(date) FROM expenses WHERE expense_report_id = ?1)
           WHERE id = ?1`,
        )
        .bind(id)
        .run()
      break
    case 'approuver':
      if (r.status !== 'soumise') return c.json({ error: 'La note doit être soumise.' }, 400)
      if (r.user_id === me.id) return c.json({ error: 'C’est l’autre associé qui approuve ta note de frais.' }, 403)
      await db.prepare("UPDATE expense_reports SET status = 'approuvee', approved_by = ?, approved_at = datetime('now') WHERE id = ?").bind(me.id, id).run()
      break
    case 'rembourser': {
      if (r.status !== 'approuvee') return c.json({ error: 'La note doit être approuvée.' }, 400)
      const date = isDate(body.date) ? body.date! : today()
      const amount = Number.isFinite(Number(body.amount_cents)) && Number(body.amount_cents) > 0 ? Math.round(Number(body.amount_cents)) : r.total_cents
      await db.batch([
        db
          .prepare("UPDATE expense_reports SET status = 'remboursee', reimbursed_on = ?, reimbursed_method = ?, reimbursed_cents = ? WHERE id = ?")
          .bind(date, body.method || null, amount, id),
        setExpenses('remboursee'),
        // Mouvement associé : solde le « Dû par la compagnie » (ne réduit pas le solde de l'associé).
        db
          .prepare("INSERT INTO partner_movements (date, user_id, type, amount_cents, expense_report_id, note) VALUES (?, ?, 'remboursement_note', ?, ?, ?)")
          .bind(date, r.user_id, amount, id, 'Remboursement de note de frais'),
      ])
      break
    }
    case 'brouillon':
      // Retour en arrière (annule l'approbation et, s'il y en a un, le remboursement).
      await db.batch([
        db
          .prepare(
            "UPDATE expense_reports SET status = 'brouillon', approved_by = NULL, approved_at = NULL, reimbursed_on = NULL, reimbursed_method = NULL, reimbursed_cents = NULL WHERE id = ?",
          )
          .bind(id),
        setExpenses('dans_note'),
        db.prepare('DELETE FROM partner_movements WHERE expense_report_id = ?').bind(id),
      ])
      break
    default:
      return c.json({ error: 'Action inconnue' }, 400)
  }
  return c.json({ ok: true })
})

expenseReports.delete('/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'))
  const r = await c.env.DB.prepare('SELECT status FROM expense_reports WHERE id = ?').bind(id).first<{ status: string }>()
  if (!r) return c.json({ error: 'Introuvable' }, 404)
  if (r.status !== 'brouillon') return c.json({ error: 'Remets la note en brouillon avant de la supprimer.' }, 400)
  const { results } = await c.env.DB.prepare('SELECT file_key FROM expenses WHERE expense_report_id = ? AND file_key IS NOT NULL').bind(id).all<{ file_key: string }>()
  for (const f of results) await trashOnDrive(c.env, f.file_key).catch(() => null)
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM expenses WHERE expense_report_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM expense_reports WHERE id = ?').bind(id),
  ])
  return c.json({ ok: true })
})
