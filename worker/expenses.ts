import { Hono } from 'hono'
import type { AppEnv } from './types'
import { isDriveError, trashOnDrive, uploadToDrive } from './drive'
import { convert, convertPending, usdCadRate } from './fx'

/* ------------------------------------------------------------------ */
/* Dépenses de la compagnie, kilométrage et factures de pigistes      */
/* ------------------------------------------------------------------ */

type Body = Record<string, unknown>
type ExpenseType = 'depense' | 'kilometrage' | 'pigiste'

const today = () => new Date().toISOString().slice(0, 10)
const cents = (v: unknown) => {
  if (v === '' || v === null || v === undefined) return 0
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? n : NaN
}
const text = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim())
const intOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** Valide et normalise le corps d'une dépense. Les montants arrivent en cents. */
async function clean(db: D1Database, body: Body): Promise<{ data?: Record<string, unknown>; error?: string }> {
  const type = (body.type ?? 'depense') as ExpenseType
  if (!['depense', 'kilometrage', 'pigiste'].includes(type)) return { error: 'Type invalide' }
  if (!isDate(body.date)) return { error: 'Date requise' }

  const d: Record<string, unknown> = {
    type,
    date: body.date,
    description: text(body.description),
    project_id: intOrNull(body.project_id),
    category_id: intOrNull(body.category_id),
    vendor: null,
    collaborator_id: null,
    vendor_invoice_no: null,
    line_id: null,
    km: null,
    km_rate_cents: null,
    trip: null,
    subtotal_cents: 0,
    gst_cents: 0,
    qst_cents: 0,
    tip_cents: 0,
    julien_pct: 50,
    status: 'payee',
    due_date: null,
    paid_on: null,
    recurrence: null,
    is_capital: body.is_capital ? 1 : 0,
    rebillable: body.rebillable ? 1 : 0,
  }

  if (type === 'kilometrage') {
    const km = Number(body.km)
    const rate = cents(body.km_rate_cents)
    if (!(km > 0)) return { error: 'Nombre de km requis' }
    if (!(rate > 0)) return { error: 'Taux par km requis' }
    Object.assign(d, { km, km_rate_cents: rate, trip: text(body.trip), subtotal_cents: Math.round(km * rate) })
  } else if (body.currency === 'USD') {
    // Montants de la facture en USD, convertis en CAD (taux du relevé de carte ou de la Banque du Canada).
    const fx = { sub: cents(body.fx_subtotal_cents), gst: cents(body.fx_gst_cents), qst: cents(body.fx_qst_cents), tip: cents(body.fx_tip_cents) }
    if (Object.values(fx).some(Number.isNaN)) return { error: 'Montant USD invalide' }
    const fxTotal = fx.sub + fx.gst + fx.qst + fx.tip
    if (!(fxTotal > 0)) return { error: 'Montant USD requis' }
    const card = cents(body.card_total_cents)
    let rate: number | null
    let source: string
    if (card > 0) {
      rate = card / fxTotal
      source = 'releve'
    } else {
      rate = await usdCadRate(db, String(body.date))
      source = 'banque_du_canada'
      if (!rate) return { error: 'Taux de la Banque du Canada indisponible pour cette date : entre le montant débité sur la carte (CAD).' }
    }
    const c = convert(fx, rate)
    // Avec le relevé, le total CAD doit tomber pile : l'écart d'arrondi va sur le montant avant taxes.
    if (card > 0 && c.total_cents !== card) {
      c.subtotal_cents += card - c.total_cents
      c.total_cents = card
    }
    Object.assign(d, c, {
      currency: 'USD',
      fx_subtotal_cents: fx.sub,
      fx_gst_cents: fx.gst,
      fx_qst_cents: fx.qst,
      fx_tip_cents: fx.tip,
      fx_rate: rate,
      fx_source: source,
    })
  } else {
    for (const k of ['subtotal_cents', 'gst_cents', 'qst_cents', 'tip_cents'] as const) {
      const v = cents(body[k])
      if (Number.isNaN(v)) return { error: `Montant invalide : ${k}` }
      d[k] = v
    }
    Object.assign(d, { currency: 'CAD', fx_subtotal_cents: null, fx_gst_cents: null, fx_qst_cents: null, fx_tip_cents: null, fx_rate: null, fx_source: null })
  }

  // Dépense d'une note de frais : payée de sa poche par l'associé de la note.
  const reportId = intOrNull(body.expense_report_id)
  if (reportId) {
    if (type === 'pigiste') return { error: 'Une facture de pigiste ne va pas dans une note de frais.' }
    const report = await db
      .prepare('SELECT r.status, u.code FROM expense_reports r JOIN users u ON u.id = r.user_id WHERE r.id = ?')
      .bind(reportId)
      .first<{ status: string; code: string }>()
    if (!report) return { error: 'Note de frais introuvable' }
    if (report.status !== 'brouillon') return { error: 'Remets la note en brouillon pour la modifier.' }
    Object.assign(d, { expense_report_id: reportId, paid_with: report.code, reimbursement_status: 'dans_note' })
  } else {
    Object.assign(d, { expense_report_id: null, paid_with: 'compagnie', reimbursement_status: null })
  }

  if (type === 'depense') {
    d.vendor = text(body.vendor)
    if (!d.vendor) return { error: 'Fournisseur requis' }
    d.vendor_invoice_no = text(body.vendor_invoice_no)
    if (!reportId && (body.recurrence === 'mensuelle' || body.recurrence === 'annuelle')) d.recurrence = body.recurrence
  }

  if (type === 'pigiste') {
    d.collaborator_id = intOrNull(body.collaborator_id)
    if (!d.collaborator_id) return { error: 'Pigiste requis' }
    if (!d.project_id) return { error: 'Projet requis pour une facture de pigiste' }
    d.vendor_invoice_no = text(body.vendor_invoice_no)
    d.line_id = intOrNull(body.line_id)
    d.status = body.status === 'a_payer' ? 'a_payer' : 'payee'
    d.due_date = isDate(body.due_date) ? body.due_date : null
    d.paid_on = d.status === 'payee' ? (isDate(body.paid_on) ? body.paid_on : d.date) : null
    // Attribution : celle de la ligne liée, sinon celle choisie, sinon 50/50.
    const pct = Number(body.julien_pct)
    if (Number.isFinite(pct) && pct >= 0 && pct <= 100) d.julien_pct = pct
    else if (d.line_id) {
      const line = await db.prepare('SELECT julien_pct FROM document_lines WHERE id = ?').bind(d.line_id).first<{ julien_pct: number }>()
      if (line) d.julien_pct = line.julien_pct
    }
  } else {
    d.paid_on = d.date
    // Imputation dans les comptes associés : 50/50 par défaut.
    const pct = Number(body.julien_pct)
    if (body.julien_pct !== null && body.julien_pct !== '' && Number.isFinite(pct) && pct >= 0 && pct <= 100) d.julien_pct = pct
  }

  d.total_cents = (d.subtotal_cents as number) + (d.gst_cents as number) + (d.qst_cents as number) + (d.tip_cents as number)
  return { data: d }
}

/* ---------- Abonnements : crée les échéances passées ---------- */

export function addPeriod(date: string, freq: 'mensuelle' | 'annuelle', anchorDay: number) {
  const [y, m] = date.split('-').map(Number)
  const ny = freq === 'annuelle' ? y + 1 : m === 12 ? y + 1 : y
  const nm = freq === 'annuelle' ? m : m === 12 ? 1 : m + 1
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(anchorDay, last)).padStart(2, '0')}`
}

/** Date de la prochaine échéance d'un abonnement (après la dernière créée ou sautée). */
export async function nextDue(db: D1Database, t: Record<string, unknown>) {
  const latest = await db
    .prepare('SELECT * FROM expenses WHERE id = ?1 OR recurring_from = ?1 ORDER BY date DESC, id DESC LIMIT 1')
    .bind(t.id)
    .first<Record<string, unknown>>()
  if (!latest) return null
  const anchor = Number(String(t.date).slice(8, 10))
  const from = t.skipped_through && String(t.skipped_through) > String(latest.date) ? String(t.skipped_through) : String(latest.date)
  return { latest, anchor, date: addPeriod(from, t.recurrence as 'mensuelle' | 'annuelle', anchor) }
}

export async function generateRecurring(db: D1Database) {
  const { results: templates } = await db
    .prepare("SELECT * FROM expenses WHERE recurrence IS NOT NULL AND recurrence_active = 1 AND type = 'depense'")
    .all<Record<string, unknown>>()
  const now = today()
  for (const t of templates) {
    const due = await nextDue(db, t)
    if (!due) continue
    let { latest, date: next } = due
    let override = t.next_subtotal_cents == null ? null : Number(t.next_subtotal_cents)
    let guard = 0
    while (next <= now && guard++ < 60) {
      const usd = latest.currency === 'USD'
      // Montant : celui prévu pour la prochaine échéance, sinon celui de la dernière.
      const baseSub = Number(usd ? latest.fx_subtotal_cents : latest.subtotal_cents) || 0
      const ratio = (k: string) => (baseSub ? (Number(usd ? latest[`fx_${k}`] : latest[k]) || 0) / baseSub : 0)
      const sub = override ?? baseSub
      const amounts = override == null
        ? { sub: baseSub, gst: Number(usd ? latest.fx_gst_cents : latest.gst_cents) || 0, qst: Number(usd ? latest.fx_qst_cents : latest.qst_cents) || 0, tip: Number(usd ? latest.fx_tip_cents : latest.tip_cents) || 0 }
        : { sub, gst: Math.round(sub * ratio('gst_cents')), qst: Math.round(sub * ratio('qst_cents')), tip: 0 }
      const total = amounts.sub + amounts.gst + amounts.qst + amounts.tip
      const row = await db
        .prepare(
          `INSERT INTO expenses (type, date, vendor, description, category_id, subtotal_cents, gst_cents, qst_cents, tip_cents, total_cents,
             julien_pct, status, paid_on, recurring_from, project_id, currency, fx_subtotal_cents, fx_gst_cents, fx_qst_cents, fx_tip_cents)
           VALUES ('depense', ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'payee', ?1, ?11, ?12, ?13, ?14, ?15, ?16, ?17) RETURNING *`,
        )
        // En USD : montants USD, convertis ensuite au taux du jour (convertPending).
        .bind(next, latest.vendor, latest.description, latest.category_id,
          usd ? 0 : amounts.sub, usd ? 0 : amounts.gst, usd ? 0 : amounts.qst, usd ? 0 : amounts.tip, usd ? 0 : total,
          latest.julien_pct, t.id, latest.project_id, usd ? 'USD' : 'CAD',
          usd ? amounts.sub : null, usd ? amounts.gst : null, usd ? amounts.qst : null, usd ? amounts.tip : null)
        .first<Record<string, unknown>>()
      if (override != null) {
        await db.prepare('UPDATE expenses SET next_subtotal_cents = NULL WHERE id = ?').bind(t.id).run()
        override = null
      }
      latest = row!
      next = addPeriod(next, t.recurrence as 'mensuelle' | 'annuelle', due.anchor)
    }
  }
  await convertPending(db)
}

/* ---------- Lecture ---------- */

const select = `
  SELECT e.*,
    cat.name AS category_name,
    col.name AS collaborator_name,
    p.name AS project_name,
    cl.company AS client_company,
    l.description AS line_description,
    ld.number AS line_document_number,
    ld.status AS line_document_status,
    COALESCE(t.recurrence, e.recurrence) AS recurrence_freq,
    COALESCE(t.recurrence_active, e.recurrence_active) AS recurrence_on,
    COALESCE(e.recurring_from, CASE WHEN e.recurrence IS NOT NULL THEN e.id END) AS subscription_id
  FROM expenses e
  LEFT JOIN expense_categories cat ON cat.id = e.category_id
  LEFT JOIN collaborators col ON col.id = e.collaborator_id
  LEFT JOIN projects p ON p.id = e.project_id
  LEFT JOIN clients cl ON cl.id = p.client_id
  LEFT JOIN document_lines l ON l.id = e.line_id
  LEFT JOIN documents ld ON ld.id = l.document_id
  LEFT JOIN expenses t ON t.id = e.recurring_from`

export const expenses = new Hono<AppEnv>()

expenses.get('/', async (c) => {
  await generateRecurring(c.env.DB)
  const q = c.req.query()
  const { results } = await c.env.DB.prepare(
    `${select}
     WHERE e.expense_report_id IS NULL
       AND (?1 IS NULL OR substr(e.date, 1, 4) = ?1)
       AND (?2 IS NULL OR e.type = ?2)
       AND (?3 IS NULL OR e.category_id = ?3)
       AND (?4 IS NULL OR e.status = ?4)
       AND (?5 IS NULL OR e.collaborator_id = ?5)
       AND (?6 IS NULL OR e.project_id = ?6)
       AND (?7 IS NULL OR e.vendor LIKE ?7 OR e.description LIKE ?7 OR col.name LIKE ?7)
       AND (?8 IS NULL OR e.id = ?8 OR e.recurring_from = ?8)
     ORDER BY e.date DESC, e.id DESC`,
  )
    .bind(
      q.year || null,
      q.type || null,
      q.category_id ? Number(q.category_id) : null,
      q.status || null,
      q.collaborator_id ? Number(q.collaborator_id) : null,
      q.project_id ? Number(q.project_id) : null,
      q.q?.trim() ? `%${q.q.trim()}%` : null,
      q.subscription_id ? Number(q.subscription_id) : null,
    )
    .all()
  return c.json(results)
})

/** Années qui ont des dépenses (pour le filtre), plus l'année en cours. */
expenses.get('/years', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT DISTINCT substr(date, 1, 4) AS y FROM expenses WHERE expense_report_id IS NULL ORDER BY y DESC',
  ).all<{ y: string }>()
  const years = new Set([String(new Date().getUTCFullYear()), ...results.map((r) => r.y)])
  return c.json([...years].sort().reverse())
})

/** Abonnements : une ligne par dépense récurrente, avec le dernier montant. */
expenses.get('/subscriptions', async (c) => {
  await generateRecurring(c.env.DB)
  const { results } = await c.env.DB.prepare(
    `SELECT t.id, t.vendor, t.description, t.recurrence, t.recurrence_active, cat.name AS category_name,
       (SELECT total_cents FROM expenses x WHERE x.id = t.id OR x.recurring_from = t.id ORDER BY date DESC, id DESC LIMIT 1) AS last_total_cents,
       (SELECT max(date) FROM expenses x WHERE x.id = t.id OR x.recurring_from = t.id) AS last_date,
       (SELECT count(*) FROM expenses x WHERE x.id = t.id OR x.recurring_from = t.id) AS occurrences,
       (SELECT count(*) FROM expenses x WHERE (x.id = t.id OR x.recurring_from = t.id) AND x.file_url IS NOT NULL) AS receipts
     FROM expenses t LEFT JOIN expense_categories cat ON cat.id = t.category_id
     WHERE t.recurrence IS NOT NULL
     ORDER BY t.recurrence_active DESC, t.vendor COLLATE NOCASE`,
  ).all()
  return c.json(results)
})

/** Prochaine échéance d'un abonnement : date et montant prévu (devise de la facture). */
expenses.get('/:id{[0-9]+}/next', async (c) => {
  const t = await c.env.DB.prepare('SELECT * FROM expenses WHERE id = ? AND recurrence IS NOT NULL').bind(Number(c.req.param('id'))).first<Record<string, unknown>>()
  if (!t) return c.json({ error: 'Abonnement introuvable' }, 404)
  const due = await nextDue(c.env.DB, t)
  if (!due) return c.json({ error: 'Abonnement vide' }, 400)
  const usd = due.latest.currency === 'USD'
  const last = Number(usd ? due.latest.fx_subtotal_cents : due.latest.subtotal_cents) || 0
  return c.json({
    date: due.date,
    currency: usd ? 'USD' : 'CAD',
    subtotal_cents: t.next_subtotal_cents == null ? last : Number(t.next_subtotal_cents),
    planned: t.next_subtotal_cents != null,
    active: !!t.recurrence_active,
  })
})

/** Montant (avant taxes) de la prochaine échéance ; null pour reprendre le dernier. */
expenses.put('/:id{[0-9]+}/next', async (c) => {
  const { subtotal_cents } = await c.req.json<{ subtotal_cents: number | null }>()
  const v = subtotal_cents == null ? null : Math.round(Number(subtotal_cents))
  if (v != null && !(v >= 0)) return c.json({ error: 'Montant invalide' }, 400)
  await c.env.DB.prepare('UPDATE expenses SET next_subtotal_cents = ? WHERE id = ? AND recurrence IS NOT NULL').bind(v, Number(c.req.param('id'))).run()
  return c.json({ ok: true })
})

/** Supprimer un abonnement et toutes ses échéances (saisie par erreur). */
expenses.delete('/:id{[0-9]+}/subscription', async (c) => {
  const id = Number(c.req.param('id'))
  const { results } = await c.env.DB.prepare('SELECT file_key FROM expenses WHERE (id = ?1 OR recurring_from = ?1) AND file_key IS NOT NULL')
    .bind(id)
    .all<{ file_key: string }>()
  for (const f of results) await trashOnDrive(c.env, f.file_key).catch(() => null)
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM expenses WHERE recurring_from = ?').bind(id),
    c.env.DB.prepare('DELETE FROM expenses WHERE id = ?').bind(id),
  ])
  return c.json({ ok: true })
})

/** Sauter la prochaine échéance (mois sans frais). */
expenses.post('/:id{[0-9]+}/skip', async (c) => {
  const t = await c.env.DB.prepare('SELECT * FROM expenses WHERE id = ? AND recurrence IS NOT NULL').bind(Number(c.req.param('id'))).first<Record<string, unknown>>()
  if (!t) return c.json({ error: 'Abonnement introuvable' }, 404)
  const due = await nextDue(c.env.DB, t)
  if (!due) return c.json({ error: 'Abonnement vide' }, 400)
  await c.env.DB.prepare('UPDATE expenses SET skipped_through = ?, next_subtotal_cents = NULL WHERE id = ?').bind(due.date, t.id).run()
  return c.json({ ok: true, skipped: due.date })
})

/** Lignes de factures d'un projet, pour lier une facture de pigiste. */
expenses.get('/project-lines', async (c) => {
  const pid = Number(c.req.query('project_id'))
  if (!pid) return c.json([])
  const { results } = await c.env.DB.prepare(
    `SELECT l.id, l.description, l.amount_cents, l.julien_pct, d.number, d.type, d.status
     FROM document_lines l JOIN documents d ON d.id = l.document_id
     WHERE d.project_id = ? AND l.kind = 'item' AND d.status NOT IN ('annulee', 'refuse', 'refusee')
     ORDER BY d.type = 'facture' DESC, d.issue_date DESC, l.position`,
  )
    .bind(pid)
    .all()
  return c.json(results)
})

expenses.get('/:id{[0-9]+}', async (c) => {
  const row = await c.env.DB.prepare(`${select} WHERE e.id = ?`).bind(Number(c.req.param('id'))).first()
  return row ? c.json(row) : c.json({ error: 'Introuvable' }, 404)
})

async function write(c: { env: { DB: D1Database }; get: (k: 'user') => { id: number } }, body: Body, id?: number) {
  const { data, error } = await clean(c.env.DB, body)
  if (error || !data) return { error }
  if (id) {
    const existing = await c.env.DB.prepare(
      'SELECT e.recurring_from, r.status AS report_status FROM expenses e LEFT JOIN expense_reports r ON r.id = e.expense_report_id WHERE e.id = ?',
    )
      .bind(id)
      .first<{ recurring_from: number | null; report_status: string | null }>()
    if (!existing) return { error: 'Introuvable' }
    if (existing.report_status && existing.report_status !== 'brouillon') return { error: 'Remets la note en brouillon pour la modifier.' }
    if (existing.recurring_from) delete data.recurrence // une échéance générée n'est pas un modèle
    const cols = Object.keys(data)
    await c.env.DB.prepare(`UPDATE expenses SET ${cols.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
      .bind(...cols.map((k) => data[k]), id)
      .run()
    return { id }
  }
  data.created_by = c.get('user').id
  const cols = Object.keys(data)
  const row = await c.env.DB.prepare(`INSERT INTO expenses (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) RETURNING id`)
    .bind(...cols.map((k) => data[k]))
    .first<{ id: number }>()
  return { id: row!.id }
}

expenses.post('/', async (c) => {
  const r = await write(c, await c.req.json<Body>())
  return r.error ? c.json({ error: r.error }, 400) : c.json({ id: r.id }, 201)
})

expenses.patch('/:id{[0-9]+}', async (c) => {
  const r = await write(c, await c.req.json<Body>(), Number(c.req.param('id')))
  return r.error ? c.json({ error: r.error }, 400) : c.json({ id: r.id })
})

/** Joint un reçu (photo ou PDF) à une dépense : rangé dans Drive, l'ancien fichier va à la corbeille. */
export async function attachExpenseFile(env: AppEnv['Bindings'], id: number, file: File) {
  const e = await env.DB.prepare(
    `SELECT e.*, col.name AS collaborator_name FROM expenses e LEFT JOIN collaborators col ON col.id = e.collaborator_id WHERE e.id = ?`,
  )
    .bind(id)
    .first<Record<string, unknown>>()
  if (!e) return { error: 'Introuvable', status: 404 as const }
  if (file.size === 0) return { error: 'Fichier manquant', status: 400 as const }
  if (file.size > 25 * 1024 * 1024) return { error: 'Fichier trop lourd (25 Mo max).', status: 400 as const }

  const ext = (file.name.match(/\.[a-z0-9]{2,5}$/i)?.[0] ?? '').toLowerCase()
  const who = String(e.type === 'pigiste' ? e.collaborator_name : e.type === 'kilometrage' ? 'Kilométrage' : e.vendor ?? 'Dépense')
  const amount = (Number(e.total_cents) / 100).toFixed(2).replace('.', ',')
  const name = `${e.date} — ${who}${e.vendor_invoice_no ? ` ${e.vendor_invoice_no}` : ''} — ${amount} $${ext}`.replace(/[\\/:*?"<>|]/g, '-')
  const folder = e.expense_report_id ? 'Notes de frais' : e.type === 'pigiste' ? 'Pigistes' : 'Dépenses'
  try {
    const up = await uploadToDrive(env, file, name, [String(e.date).slice(0, 4), folder])
    if (e.file_key) await trashOnDrive(env, String(e.file_key))
    await env.DB.prepare("UPDATE expenses SET file_key = ?, file_name = ?, file_url = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(up.id, up.name, up.webViewLink, id)
      .run()
    return { file_name: up.name, file_url: up.webViewLink }
  } catch (err) {
    if (isDriveError(err)) return { error: err.message, status: 400 as const }
    throw err
  }
}

expenses.post('/:id{[0-9]+}/file', async (c) => {
  const form = await c.req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) return c.json({ error: 'Fichier manquant' }, 400)
  const r = await attachExpenseFile(c.env, Number(c.req.param('id')), file)
  return 'error' in r ? c.json({ error: r.error }, r.status) : c.json(r)
})

expenses.delete('/:id{[0-9]+}/file', async (c) => {
  const id = Number(c.req.param('id'))
  const e = await c.env.DB.prepare('SELECT file_key FROM expenses WHERE id = ?').bind(id).first<{ file_key: string | null }>()
  if (e?.file_key) await trashOnDrive(c.env, e.file_key).catch(() => null)
  await c.env.DB.prepare("UPDATE expenses SET file_key = NULL, file_name = NULL, file_url = NULL, updated_at = datetime('now') WHERE id = ?").bind(id).run()
  return c.json({ ok: true })
})

/** Marquer payée / à payer (factures de pigistes). */
expenses.post('/:id{[0-9]+}/status', async (c) => {
  const { status, paid_on } = await c.req.json<{ status: string; paid_on?: string }>()
  if (status !== 'payee' && status !== 'a_payer') return c.json({ error: 'Statut invalide' }, 400)
  await c.env.DB.prepare("UPDATE expenses SET status = ?, paid_on = ?, updated_at = datetime('now') WHERE id = ?")
    .bind(status, status === 'payee' ? (isDate(paid_on) ? paid_on : today()) : null, Number(c.req.param('id')))
    .run()
  return c.json({ ok: true })
})

/** Arrêter ou reprendre un abonnement. */
expenses.post('/:id{[0-9]+}/recurrence', async (c) => {
  const { active } = await c.req.json<{ active: boolean }>()
  await c.env.DB.prepare('UPDATE expenses SET recurrence_active = ? WHERE id = ? AND recurrence IS NOT NULL')
    .bind(active ? 1 : 0, Number(c.req.param('id')))
    .run()
  return c.json({ ok: true })
})

expenses.delete('/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'))
  const locked = await c.env.DB.prepare(
    "SELECT 1 FROM expenses e JOIN expense_reports r ON r.id = e.expense_report_id WHERE e.id = ? AND r.status <> 'brouillon'",
  )
    .bind(id)
    .first()
  if (locked) return c.json({ error: 'Remets la note en brouillon pour la modifier.' }, 400)
  // Supprimer le modèle d'un abonnement : l'échéance suivante devient le modèle.
  const t = await c.env.DB.prepare('SELECT recurrence, recurrence_active FROM expenses WHERE id = ?').bind(id).first<{
    recurrence: string | null
    recurrence_active: number
  }>()
  if (t?.recurrence) {
    const heir = await c.env.DB.prepare('SELECT id FROM expenses WHERE recurring_from = ? ORDER BY date LIMIT 1').bind(id).first<{ id: number }>()
    if (heir) {
      await c.env.DB.batch([
        c.env.DB.prepare('UPDATE expenses SET recurrence = ?, recurrence_active = ?, recurring_from = NULL WHERE id = ?').bind(t.recurrence, t.recurrence_active, heir.id),
        c.env.DB.prepare('UPDATE expenses SET recurring_from = ? WHERE recurring_from = ? AND id <> ?').bind(heir.id, id, heir.id),
      ])
    }
  }
  const f = await c.env.DB.prepare('SELECT file_key FROM expenses WHERE id = ?').bind(id).first<{ file_key: string | null }>()
  if (f?.file_key) await trashOnDrive(c.env, f.file_key).catch(() => null)
  await c.env.DB.prepare('DELETE FROM expenses WHERE id = ?').bind(id).run()
  return c.json({ ok: true })
})

/* ---------- Catégories ---------- */

export const expenseCategories = new Hono<AppEnv>()

expenseCategories.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT cat.*, (SELECT count(*) FROM expenses e WHERE e.category_id = cat.id) AS used
     FROM expense_categories cat ORDER BY cat.hidden, cat.position, cat.name COLLATE NOCASE`,
  ).all()
  return c.json(results)
})

expenseCategories.post('/', async (c) => {
  const name = text((await c.req.json<Body>()).name)
  if (!name) return c.json({ error: 'Nom requis' }, 400)
  try {
    const row = await c.env.DB.prepare(
      'INSERT INTO expense_categories (name, position) VALUES (?, (SELECT COALESCE(max(position), 0) + 1 FROM expense_categories)) RETURNING id',
    )
      .bind(name)
      .first<{ id: number }>()
    return c.json(row, 201)
  } catch {
    return c.json({ error: 'Cette catégorie existe déjà.' }, 409)
  }
})

expenseCategories.patch('/:id{[0-9]+}', async (c) => {
  const body = await c.req.json<Body>()
  const id = Number(c.req.param('id'))
  const name = 'name' in body ? text(body.name) : undefined
  if (name === null) return c.json({ error: 'Nom requis' }, 400)
  try {
    if (name !== undefined) await c.env.DB.prepare('UPDATE expense_categories SET name = ? WHERE id = ?').bind(name, id).run()
    if ('hidden' in body) await c.env.DB.prepare('UPDATE expense_categories SET hidden = ? WHERE id = ?').bind(body.hidden ? 1 : 0, id).run()
  } catch {
    return c.json({ error: 'Cette catégorie existe déjà.' }, 409)
  }
  return c.json({ ok: true })
})

expenseCategories.delete('/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'))
  const used = await c.env.DB.prepare('SELECT count(*) AS n FROM expenses WHERE category_id = ?').bind(id).first<{ n: number }>()
  if (used && used.n > 0) return c.json({ error: `Utilisée par ${used.n} dépense(s) : masque-la plutôt.` }, 409)
  await c.env.DB.prepare('DELETE FROM expense_categories WHERE id = ?').bind(id).run()
  return c.json({ ok: true })
})
