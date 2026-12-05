import { Hono } from 'hono'
import type { AppEnv } from './types'
import { generateRecurring } from './expenses'

/* ------------------------------------------------------------------ */
/* Finances : comptes associés, mouvements, rapports                  */
/* Outil de gestion interne, pas un document fiscal.                  */
/* ------------------------------------------------------------------ */

export type Range = { from: string; to: string }
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

function range(q: Record<string, string>): Range {
  const y = new Date().getFullYear()
  return { from: isDate(q.from) ? q.from : `${y}-01-01`, to: isDate(q.to) ? q.to : `${y}-12-31` }
}

const pctSplit = (cents: number, pct: number) => {
  const j = Math.round((cents * pct) / 100)
  return { julien: j, manon: cents - j }
}

/* ---------- Revenus encaissés (prorata des paiements, hors taxes) ---------- */

type Encaissement = {
  payment_id: number
  paid_on: string
  amount_cents: number
  document_id: number
  number: string | null
  title: string | null
  client: string | null
  ht_cents: number
  julien_cents: number
  manon_cents: number
}

export async function encaissements(db: D1Database, r: Range): Promise<Encaissement[]> {
  const { results: pays } = await db
    .prepare(
      `SELECT p.id, p.paid_on, p.amount_cents, d.id AS document_id, d.number, d.title, d.subtotal_cents, d.total_cents, c.company AS client
       FROM payments p JOIN documents d ON d.id = p.document_id
       JOIN projects pr ON pr.id = d.project_id JOIN clients c ON c.id = pr.client_id
       WHERE p.paid_on BETWEEN ? AND ? AND d.type = 'facture' AND d.status <> 'annulee'
       ORDER BY p.paid_on, p.id`,
    )
    .bind(r.from, r.to)
    .all<{ id: number; paid_on: string; amount_cents: number; document_id: number; number: string | null; title: string | null; subtotal_cents: number; total_cents: number; client: string }>()
  if (!pays.length) return []
  const ids = [...new Set(pays.map((p) => p.document_id))]
  const { results: lines } = await db
    .prepare(`SELECT document_id, amount_cents, julien_pct FROM document_lines WHERE kind = 'item' AND document_id IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids)
    .all<{ document_id: number; amount_cents: number; julien_pct: number }>()
  // Part de Julien dans le hors-taxes de chaque facture.
  const share = new Map<number, number>()
  for (const id of ids) {
    const ls = lines.filter((l) => l.document_id === id)
    const total = ls.reduce((s, l) => s + l.amount_cents, 0)
    const j = ls.reduce((s, l) => s + (l.amount_cents * l.julien_pct) / 100, 0)
    share.set(id, total ? j / total : 0.5)
  }
  return pays.map((p) => {
    // Paiement TTC → part hors taxes de la facture.
    const ht = p.total_cents ? Math.round((p.amount_cents * p.subtotal_cents) / p.total_cents) : p.amount_cents
    const j = Math.round(ht * (share.get(p.document_id) ?? 0.5))
    return {
      payment_id: p.id,
      paid_on: p.paid_on,
      amount_cents: p.amount_cents,
      document_id: p.document_id,
      number: p.number,
      title: p.title,
      client: p.client,
      ht_cents: ht,
      julien_cents: j,
      manon_cents: ht - j,
    }
  })
}

/* ---------- Dépenses et pigistes de la période (hors taxes récupérables) ---------- */

type Cost = {
  id: number
  type: string
  date: string
  label: string
  description: string | null
  category: string | null
  cost_cents: number
  julien_cents: number
  manon_cents: number
  expense_report_id: number | null
  report_number: string | null
}

export async function costs(db: D1Database, r: Range): Promise<Cost[]> {
  const { results } = await db
    .prepare(
      `SELECT e.id, e.type, e.date, e.description, e.subtotal_cents, e.tip_cents, e.julien_pct, e.expense_report_id,
         COALESCE(e.vendor, col.name, 'Kilométrage') AS label, cat.name AS category, rep.number AS report_number
       FROM expenses e
       LEFT JOIN collaborators col ON col.id = e.collaborator_id
       LEFT JOIN expense_categories cat ON cat.id = e.category_id
       LEFT JOIN expense_reports rep ON rep.id = e.expense_report_id
       WHERE e.date BETWEEN ? AND ?
       ORDER BY e.date, e.id`,
    )
    .bind(r.from, r.to)
    .all<{ id: number; type: string; date: string; description: string | null; subtotal_cents: number; tip_cents: number; julien_pct: number; expense_report_id: number | null; label: string; category: string | null; report_number: string | null }>()
  return results.map((e) => {
    // Coût pour la compagnie : avant taxes (TPS/TVQ récupérables) + pourboire.
    const cost = e.subtotal_cents + e.tip_cents
    const s = pctSplit(cost, e.julien_pct)
    return {
      id: e.id,
      type: e.type,
      date: e.date,
      label: e.label,
      description: e.description,
      category: e.type === 'pigiste' ? 'Pigiste' : e.category,
      cost_cents: cost,
      julien_cents: s.julien,
      manon_cents: s.manon,
      expense_report_id: e.expense_report_id,
      report_number: e.report_number,
    }
  })
}

export const finances = new Hono<AppEnv>()

/* ---------- Comptes associés ---------- */

finances.get('/partners', async (c) => {
  const r = range(c.req.query())
  const db = c.env.DB
  await generateRecurring(db)
  const [enc, cst, users, movs, owed] = await Promise.all([
    encaissements(db, r),
    costs(db, r),
    db.prepare('SELECT id, code, name FROM users ORDER BY id').all<{ id: number; code: 'julien' | 'manon'; name: string }>(),
    db
      .prepare(
        `SELECT m.*, u.code AS user_code, u.name AS user_name, rep.number AS report_number
         FROM partner_movements m JOIN users u ON u.id = m.user_id LEFT JOIN expense_reports rep ON rep.id = m.expense_report_id
         WHERE m.date BETWEEN ? AND ? ORDER BY m.date DESC, m.id DESC`,
      )
      .bind(r.from, r.to)
      .all<{ id: number; date: string; user_id: number; user_code: string; type: string; amount_cents: number; nature: string | null; note: string | null }>(),
    // Dû par la compagnie, à aujourd'hui : notes de frais pas encore remboursées.
    db
      .prepare(
        `SELECT r.user_id, sum(e.total_cents) AS cents FROM expense_reports r JOIN expenses e ON e.expense_report_id = r.id
         WHERE r.status <> 'remboursee' GROUP BY r.user_id`,
      )
      .all<{ user_id: number; cents: number }>(),
  ])

  const partners = users.results.map((u) => {
    const key = u.code === 'julien' ? 'julien_cents' : 'manon_cents'
    const revenue = enc.reduce((s, p) => s + p[key], 0)
    const freelance = cst.filter((x) => x.type === 'pigiste').reduce((s, x) => s + x[key], 0)
    const expenses = cst.filter((x) => x.type !== 'pigiste').reduce((s, x) => s + x[key], 0)
    const mine = movs.results.filter((m) => m.user_id === u.id)
    const withdrawals = mine.filter((m) => m.type === 'retrait').reduce((s, m) => s + m.amount_cents, 0)
    const contributions = mine.filter((m) => m.type === 'apport').reduce((s, m) => s + m.amount_cents, 0)
    const advances = mine.filter((m) => m.type === 'retrait' && m.nature === 'avance').reduce((s, m) => s + m.amount_cents, 0)
      - mine.filter((m) => m.type === 'apport' && m.nature === 'remboursement_avance').reduce((s, m) => s + m.amount_cents, 0)
    return {
      user_id: u.id,
      code: u.code,
      name: u.name,
      revenue_cents: revenue,
      freelance_cents: freelance,
      expenses_cents: expenses,
      withdrawals_cents: withdrawals,
      contributions_cents: contributions,
      balance_cents: revenue - freelance - expenses - withdrawals + contributions,
      owed_by_company_cents: owed.results.find((o) => o.user_id === u.id)?.cents ?? 0,
      advances_cents: Math.max(0, advances),
    }
  })

  return c.json({
    range: r,
    partners,
    agency: {
      revenue_cents: enc.reduce((s, p) => s + p.ht_cents, 0),
      freelance_cents: cst.filter((x) => x.type === 'pigiste').reduce((s, x) => s + x.cost_cents, 0),
      expenses_cents: cst.filter((x) => x.type !== 'pigiste').reduce((s, x) => s + x.cost_cents, 0),
    },
    detail: { revenue: enc, costs: cst, movements: movs.results },
  })
})

/* ---------- Mouvements (retraits / apports) ---------- */

finances.post('/movements', async (c) => {
  const b = await c.req.json<{ date?: string; user_id?: number; type?: string; amount_cents?: number; nature?: string; note?: string }>()
  if (!isDate(b.date)) return c.json({ error: 'Date requise' }, 400)
  if (b.type !== 'retrait' && b.type !== 'apport') return c.json({ error: 'Type invalide' }, 400)
  const amount = Math.round(Number(b.amount_cents))
  if (!(amount > 0)) return c.json({ error: 'Montant requis' }, 400)
  const natures = ['salaire', 'dividende', 'avance', 'remboursement_avance', 'autre']
  const user = await c.env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(Number(b.user_id)).first()
  if (!user) return c.json({ error: 'Associé requis' }, 400)
  const row = await c.env.DB.prepare('INSERT INTO partner_movements (date, user_id, type, amount_cents, nature, note) VALUES (?, ?, ?, ?, ?, ?) RETURNING id')
    .bind(b.date, Number(b.user_id), b.type, amount, natures.includes(b.nature ?? '') ? b.nature : 'autre', b.note?.trim() || null)
    .first<{ id: number }>()
  return c.json(row, 201)
})

finances.delete('/movements/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'))
  const m = await c.env.DB.prepare('SELECT type FROM partner_movements WHERE id = ?').bind(id).first<{ type: string }>()
  if (!m) return c.json({ error: 'Introuvable' }, 404)
  if (m.type === 'remboursement_note') return c.json({ error: 'Ce mouvement vient d’une note de frais : remets la note en brouillon.' }, 400)
  await c.env.DB.prepare('DELETE FROM partner_movements WHERE id = ?').bind(id).run()
  return c.json({ ok: true })
})

/* ---------- Rapports ---------- */

/** TPS/TVQ : perçues (factures émises) − payées (dépenses, pigistes, notes de frais). */
/** TPS/TVQ d'une période : perçues (factures émises) − payées (dépenses, pigistes, notes de frais). */
export async function taxReport(db: D1Database, r: Range) {
  const [collected, paid] = await Promise.all([
    db
      .prepare(
        `SELECT d.id, d.number, d.issue_date AS date, c.company AS label, d.subtotal_cents, d.gst_cents, d.qst_cents
         FROM documents d JOIN projects p ON p.id = d.project_id JOIN clients c ON c.id = p.client_id
         WHERE d.type = 'facture' AND d.status NOT IN ('brouillon', 'annulee') AND d.issue_date BETWEEN ? AND ?
         ORDER BY d.issue_date, d.number`,
      )
      .bind(r.from, r.to)
      .all(),
    db
      .prepare(
        `SELECT e.id, e.type, e.date, COALESCE(e.vendor, col.name, 'Kilométrage') AS label, e.vendor_invoice_no AS number,
           e.subtotal_cents, e.gst_cents, e.qst_cents, e.file_url, rep.number AS report_number
         FROM expenses e LEFT JOIN collaborators col ON col.id = e.collaborator_id LEFT JOIN expense_reports rep ON rep.id = e.expense_report_id
         WHERE e.date BETWEEN ? AND ? AND (e.gst_cents <> 0 OR e.qst_cents <> 0)
         ORDER BY e.date, e.id`,
      )
      .bind(r.from, r.to)
      .all(),
  ])
  type T = { gst_cents: number; qst_cents: number }
  const sum = (rows: T[], k: keyof T) => rows.reduce((s, x) => s + x[k], 0)
  const col = collected.results as T[]
  const pd = paid.results as T[]
  return {
    range: r,
    collected: { gst_cents: sum(col, 'gst_cents'), qst_cents: sum(col, 'qst_cents'), rows: collected.results },
    paid: { gst_cents: sum(pd, 'gst_cents'), qst_cents: sum(pd, 'qst_cents'), rows: paid.results },
    net: { gst_cents: sum(col, 'gst_cents') - sum(pd, 'gst_cents'), qst_cents: sum(col, 'qst_cents') - sum(pd, 'qst_cents') },
  }
}

finances.get('/reports/taxes', async (c) => {
  await generateRecurring(c.env.DB)
  const r = range(c.req.query())
  const filing = await c.env.DB.prepare('SELECT id, filed_on, note FROM tax_filings WHERE period_from = ? AND period_to = ?').bind(r.from, r.to).first()
  return c.json({ ...(await taxReport(c.env.DB, r)), filing })
})

/* ---------- Déclarations TPS/TVQ faites (pour « À garder de côté ») ---------- */

finances.get('/tax-filings', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM tax_filings ORDER BY period_from DESC').all()
  return c.json(results)
})

finances.post('/tax-filings', async (c) => {
  const b = await c.req.json<{ from?: string; to?: string; filed_on?: string }>()
  if (!isDate(b.from) || !isDate(b.to) || b.from! > b.to!) return c.json({ error: 'Période invalide' }, 400)
  const rep = await taxReport(c.env.DB, { from: b.from!, to: b.to! })
  await c.env.DB.prepare(
    `INSERT INTO tax_filings (period_from, period_to, filed_on, gst_cents, qst_cents, user_id) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(period_from, period_to) DO UPDATE SET filed_on = excluded.filed_on, gst_cents = excluded.gst_cents, qst_cents = excluded.qst_cents, user_id = excluded.user_id`,
  )
    .bind(b.from, b.to, isDate(b.filed_on) ? b.filed_on : new Date().toISOString().slice(0, 10), rep.net.gst_cents, rep.net.qst_cents, c.get('user').id)
    .run()
  return c.json({ ok: true }, 201)
})

finances.delete('/tax-filings/:id{[0-9]+}', async (c) => {
  await c.env.DB.prepare('DELETE FROM tax_filings WHERE id = ?').bind(Number(c.req.param('id'))).run()
  return c.json({ ok: true })
})

/** Dépenses par catégorie et par mois (hors pigistes), immobilisations à part. */
finances.get('/reports/expenses', async (c) => {
  const r = range(c.req.query())
  await generateRecurring(c.env.DB)
  const { results } = await c.env.DB.prepare(
    `SELECT e.id, e.type, e.date, COALESCE(e.vendor, col.name, 'Kilométrage') AS label, e.description, e.vendor_invoice_no AS number,
       CASE WHEN e.type = 'pigiste' THEN 'Pigistes' ELSE COALESCE(cat.name, 'Sans catégorie') END AS category,
       e.subtotal_cents, e.gst_cents, e.qst_cents, e.tip_cents, e.total_cents, e.julien_pct, e.is_capital,
       e.currency, e.fx_subtotal_cents + COALESCE(e.fx_gst_cents, 0) + COALESCE(e.fx_qst_cents, 0) + COALESCE(e.fx_tip_cents, 0) AS fx_total_cents, e.fx_rate, e.fx_source,
       CASE WHEN e.expense_report_id IS NULL THEN 'Compagnie' ELSE 'Note de frais ' || rep.number END AS paid_by, e.file_url
     FROM expenses e
     LEFT JOIN expense_categories cat ON cat.id = e.category_id
     LEFT JOIN collaborators col ON col.id = e.collaborator_id
     LEFT JOIN expense_reports rep ON rep.id = e.expense_report_id
     WHERE e.date BETWEEN ? AND ? ORDER BY e.date, e.id`,
  )
    .bind(r.from, r.to)
    .all()
  return c.json({ range: r, rows: results })
})

/** Revenus : facturé (date d'émission) et encaissé (date de paiement), hors taxes. */
finances.get('/reports/revenue', async (c) => {
  const r = range(c.req.query())
  const db = c.env.DB
  const [invoiced, enc] = await Promise.all([
    db
      .prepare(
        `SELECT d.id, d.number, d.issue_date AS date, d.title, c.company AS client, d.subtotal_cents, d.total_cents, d.status
         FROM documents d JOIN projects p ON p.id = d.project_id JOIN clients c ON c.id = p.client_id
         WHERE d.type = 'facture' AND d.status NOT IN ('brouillon', 'annulee') AND d.issue_date BETWEEN ? AND ?
         ORDER BY d.issue_date, d.number`,
      )
      .bind(r.from, r.to)
      .all(),
    encaissements(db, r),
  ])
  return c.json({ range: r, invoiced: invoiced.results, collected: enc })
})

/** T4A : honoraires payés aux pigistes dans l'année civile, hors taxes. */
finances.get('/reports/t4a', async (c) => {
  const year = Number(c.req.query('year')) || new Date().getFullYear()
  const { results } = await c.env.DB.prepare(
    `SELECT col.id, col.name, col.kind, col.postal_address, col.business_number, col.gst_number, col.qst_number,
       sum(e.subtotal_cents) AS fees_cents, count(*) AS invoices
     FROM expenses e JOIN collaborators col ON col.id = e.collaborator_id
     WHERE e.type = 'pigiste' AND e.status = 'payee' AND substr(e.paid_on, 1, 4) = ?
     GROUP BY col.id ORDER BY fees_cents DESC`,
  )
    .bind(String(year))
    .all()
  return c.json({ year, rows: results })
})
