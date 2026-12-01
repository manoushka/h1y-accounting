import { Hono } from 'hono'
import type { AppEnv } from './types'
import { getSettings, type Settings } from './settings'

/* ------------------------------------------------------------------ */
/* Types et calculs                                                    */
/* ------------------------------------------------------------------ */

export const GST_RATE = 0.05
export const QST_RATE = 0.09975

type DocType = 'devis' | 'facture'

type LineInput = {
  kind?: 'item' | 'section'
  description?: string
  details?: string | null
  quantity?: number
  unit?: string | null
  unit_price_cents?: number
  julien_pct?: number
  source_line_id?: number | null
}

type CleanLine = {
  kind: 'item' | 'section'
  description: string
  details: string | null
  quantity: number
  unit: string | null
  unit_price_cents: number
  amount_cents: number
  julien_pct: number
  source_line_id: number | null
}

const today = () => new Date().toISOString().slice(0, 10)
const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function cleanLines(lines: LineInput[]): CleanLine[] {
  return lines
    .map((l) => {
      const kind = l.kind === 'section' ? 'section' : 'item'
      const description = String(l.description ?? '').trim()
      const quantity = kind === 'item' ? Number(l.quantity ?? 1) : 0
      const unit_price_cents = kind === 'item' ? Math.round(Number(l.unit_price_cents ?? 0)) : 0
      const pct = Math.round(Number(l.julien_pct ?? 50))
      return {
        kind,
        description,
        details: l.details ? String(l.details).trim() || null : null,
        quantity: Number.isFinite(quantity) ? quantity : 0,
        unit: kind === 'item' && l.unit ? String(l.unit).trim() || null : null,
        unit_price_cents: Number.isFinite(unit_price_cents) ? unit_price_cents : 0,
        amount_cents: kind === 'item' ? Math.round((Number.isFinite(quantity) ? quantity : 0) * unit_price_cents) : 0,
        julien_pct: Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 50)),
        source_line_id: l.source_line_id ?? null,
      } satisfies CleanLine
    })
    // Une section peut être sans titre (elle regroupe quand même ses lignes).
    .filter((l) => l.kind === 'section' || l.description !== '' || l.amount_cents !== 0)
}

export function computeTotals(lines: { kind: string; amount_cents: number }[], taxable: boolean) {
  const subtotal = lines.filter((l) => l.kind === 'item').reduce((s, l) => s + l.amount_cents, 0)
  const gst = taxable ? Math.round(subtotal * GST_RATE) : 0
  const qst = taxable ? Math.round(subtotal * QST_RATE) : 0
  return { subtotal_cents: subtotal, gst_cents: gst, qst_cents: qst, total_cents: subtotal + gst + qst }
}

function randomToken() {
  const buf = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...buf)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Parts Julien / Manon d'un ensemble de lignes (hors taxes). */
export function splitByPartner(
  lines: { id?: number; kind: string; amount_cents: number; julien_pct: number }[],
  costs: { line_id?: number | null; subtotal_cents: number; julien_pct: number }[] = [],
) {
  let julien = 0
  let manon = 0
  let grossJ = 0
  let grossM = 0
  let freelance = 0
  const rest = [...costs]
  for (const l of lines) {
    if (l.kind !== 'item') continue
    const gj = Math.round((l.amount_cents * l.julien_pct) / 100)
    grossJ += gj
    grossM += l.amount_cents - gj
    // Pigistes imputés comme la ligne : on répartit le net de la ligne (évite les cents d'arrondi).
    let net = l.amount_cents
    for (let i = rest.length - 1; i >= 0; i--) {
      const c = rest[i]
      if (c.line_id === l.id && Math.abs(c.julien_pct - l.julien_pct) < 1e-6) {
        net -= c.subtotal_cents
        freelance += c.subtotal_cents
        rest.splice(i, 1)
      }
    }
    const j = Math.round((net * l.julien_pct) / 100)
    julien += j
    manon += net - j
  }
  // Pigistes imputés autrement : retirés selon leur propre attribution (hors taxes).
  for (const c of rest) {
    const j = Math.round((c.subtotal_cents * c.julien_pct) / 100)
    julien -= j
    manon -= c.subtotal_cents - j
    freelance += c.subtotal_cents
  }
  return { julien_cents: julien, manon_cents: manon, gross_julien_cents: grossJ, gross_manon_cents: grossM, freelance_cents: freelance }
}

/** % Julien pondéré par les montants (pour une ligne d'acompte ou de solde). */
function weightedPct(lines: { kind: string; amount_cents: number; julien_pct: number }[]) {
  const items = lines.filter((l) => l.kind === 'item' && l.amount_cents > 0)
  const total = items.reduce((s, l) => s + l.amount_cents, 0)
  if (!total) return 50
  return Math.round(items.reduce((s, l) => s + l.amount_cents * l.julien_pct, 0) / total)
}

/* ------------------------------------------------------------------ */
/* Lecture                                                             */
/* ------------------------------------------------------------------ */

type DocRow = {
  id: number
  type: DocType
  client_id: number
  project_id: number
  status: string
  taxable: number
  number: string | null
  title: string | null
  deposit_pct: number | null
  subtotal_cents: number
  notes: string | null
  terms: string | null
  source_quote_id: number | null
  show_legal_footer: number
}

const paidSql = `(SELECT coalesce(sum(amount_cents), 0) FROM payments pa WHERE pa.document_id = d.id)`

const listSelect = `
  SELECT d.id, d.type, d.number, d.status, d.title, d.issue_date, d.due_date, d.valid_until, d.sent_at,
         d.subtotal_cents, d.total_cents, d.project_id, d.source_quote_id, d.created_at,
         p.name AS project_name, c.id AS client_id, c.company AS client_company, c.code AS client_code,
         ${paidSql} AS paid_cents,
         d.total_cents - ${paidSql} AS balance_cents
  FROM documents d
  JOIN projects p ON p.id = d.project_id
  JOIN clients c ON c.id = p.client_id`

async function loadDocument(db: D1Database, id: number) {
  const doc = await db
    .prepare(
      `SELECT d.*, p.name AS project_name, p.client_id, c.company AS client_company, c.code AS client_code,
              ${paidSql} AS paid_cents, d.total_cents - ${paidSql} AS balance_cents
       FROM documents d JOIN projects p ON p.id = d.project_id JOIN clients c ON c.id = p.client_id
       WHERE d.id = ?`,
    )
    .bind(id)
    .first<DocRow>()
  if (!doc) return null
  const [lines, payments, client, children, source, freelance] = await Promise.all([
    db.prepare('SELECT * FROM document_lines WHERE document_id = ? ORDER BY position, id').bind(id).all(),
    db.prepare('SELECT * FROM payments WHERE document_id = ? ORDER BY paid_on, id').bind(id).all(),
    db.prepare('SELECT * FROM clients WHERE id = ?').bind(doc.client_id).first(),
    db.prepare(`${listSelect} WHERE d.source_quote_id = ? ORDER BY d.id`).bind(id).all(),
    doc.source_quote_id
      ? db.prepare('SELECT id, number, status FROM documents WHERE id = ?').bind(doc.source_quote_id).first()
      : Promise.resolve(null),
    db
      .prepare(
        `SELECT e.id, e.subtotal_cents, e.julien_pct, e.status, e.line_id, col.name AS collaborator_name
         FROM expenses e JOIN document_lines l ON l.id = e.line_id LEFT JOIN collaborators col ON col.id = e.collaborator_id
         WHERE e.type = 'pigiste' AND l.document_id = ?`,
      )
      .bind(id)
      .all(),
  ])
  const invoiced = (children.results as { status: string; subtotal_cents: number }[])
    .filter((ch) => ch.status !== 'annulee' && ch.status !== 'brouillon')
    .reduce((s, ch) => s + ch.subtotal_cents, 0)
  return {
    ...doc,
    lines: lines.results,
    payments: payments.results,
    client,
    invoices: children.results,
    source_quote: source,
    invoiced_subtotal_cents: invoiced,
    remaining_subtotal_cents: (doc.subtotal_cents as number) - invoiced,
    split: splitByPartner(lines.results as { id: number; kind: string; amount_cents: number; julien_pct: number }[], freelance.results as { line_id: number; subtotal_cents: number; julien_pct: number }[]),
    freelance: freelance.results,
  }
}

/* ------------------------------------------------------------------ */
/* Écriture                                                            */
/* ------------------------------------------------------------------ */

const DOC_FIELDS = ['title', 'issue_date', 'due_date', 'valid_until', 'deposit_pct', 'notes', 'terms', 'owner_id', 'project_id'] as const

function pickFields(body: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const k of DOC_FIELDS) {
    if (!(k in body)) continue
    const v = body[k]
    if (k === 'deposit_pct' || k === 'owner_id' || k === 'project_id') out[k] = v === '' || v == null ? null : Number(v)
    else out[k] = v == null || String(v).trim() === '' ? null : String(v)
  }
  if ('taxable' in body) out.taxable = body.taxable ? 1 : 0
  if ('show_legal_footer' in body) out.show_legal_footer = body.show_legal_footer ? 1 : 0
  return out
}

async function writeLines(db: D1Database, documentId: number, lines: CleanLine[], taxable: boolean) {
  const totals = computeTotals(lines, taxable)
  await db.batch([
    db.prepare('DELETE FROM document_lines WHERE document_id = ?').bind(documentId),
    ...lines.map((l, i) =>
      db
        .prepare(
          `INSERT INTO document_lines (document_id, position, kind, description, details, quantity, unit, unit_price_cents, amount_cents, julien_pct, source_line_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(documentId, i, l.kind, l.description, l.details, l.quantity, l.unit, l.unit_price_cents, l.amount_cents, l.julien_pct, l.source_line_id),
    ),
    db
      .prepare(`UPDATE documents SET subtotal_cents = ?, gst_cents = ?, qst_cents = ?, total_cents = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(totals.subtotal_cents, totals.gst_cents, totals.qst_cents, totals.total_cents, documentId),
  ])
}

async function createDraft(
  db: D1Database,
  s: Settings,
  type: DocType,
  fields: Record<string, unknown>,
  lines: CleanLine[],
  ownerId: number,
) {
  const issue = (fields.issue_date as string) ?? today()
  const data: Record<string, unknown> = {
    type,
    status: 'brouillon',
    issue_date: issue,
    owner_id: ownerId,
    taxable: 1,
    show_legal_footer: type === 'devis' ? 0 : 1,
    notes: type === 'devis' ? s.quote_notes ?? null : s.invoice_notes ?? null,
    terms: type === 'devis' ? s.quote_terms ?? null : s.invoice_terms ?? null,
    ...(type === 'devis'
      ? { valid_until: addDays(issue, Number(s.quote_validity_days ?? 30)) }
      : { due_date: addDays(issue, Number(s.payment_terms_days ?? 30)) }),
    ...fields,
  }
  const cols = Object.keys(data)
  const row = await db
    .prepare(`INSERT INTO documents (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) RETURNING id`)
    .bind(...Object.values(data))
    .first<{ id: number }>()
  await writeLines(db, row!.id, lines, data.taxable === 1)
  return row!.id
}

function sellerSnapshot(s: Settings) {
  return JSON.stringify({
    name: s.studio_name, address_line1: s.address_line1, address_line2: s.address_line2, city: s.city,
    province: s.province, postal_code: s.postal_code, country: s.country, neq: s.neq, phone: s.phone,
    email: s.email, website: s.website, gst_number: s.gst_number, qst_number: s.qst_number,
  })
}

function billToSnapshot(c: Record<string, unknown>) {
  const keys = ['company', 'contact_name', 'email', 'phone', 'address_line1', 'address_line2', 'city', 'province', 'postal_code', 'country', 'language']
  return JSON.stringify(Object.fromEntries(keys.map((k) => [k, c[k] ?? null])))
}

/** Recalcule le statut d'une facture selon ses paiements. */
async function refreshInvoiceStatus(db: D1Database, id: number) {
  const d = await db
    .prepare(`SELECT d.status, d.total_cents, ${paidSql} AS paid FROM documents d WHERE d.id = ?`)
    .bind(id)
    .first<{ status: string; total_cents: number; paid: number }>()
  if (!d || d.status === 'brouillon' || d.status === 'annulee') return
  const status = d.paid <= 0 ? 'envoyee' : d.paid >= d.total_cents ? 'payee' : 'partiellement_payee'
  if (status !== d.status) await db.prepare(`UPDATE documents SET status = ?, updated_at = datetime('now') WHERE id = ?`).bind(status, id).run()
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

export const documents = new Hono<AppEnv>()

documents.get('/', async (c) => {
  const q = c.req.query()
  const where: string[] = []
  const args: unknown[] = []
  if (q.type) (where.push('d.type = ?'), args.push(q.type))
  if (q.client_id) (where.push('c.id = ?'), args.push(Number(q.client_id)))
  if (q.project_id) (where.push('d.project_id = ?'), args.push(Number(q.project_id)))
  if (q.status === 'impayees') where.push(`d.status IN ('envoyee', 'partiellement_payee')`)
  else if (q.status === 'en_retard') where.push(`d.status IN ('envoyee', 'partiellement_payee') AND d.due_date < date('now')`)
  else if (q.status === 'en_attente') where.push(`d.status = 'envoye'`)
  else if (q.status) (where.push('d.status = ?'), args.push(q.status))
  if (q.q) {
    where.push('(d.number LIKE ? OR d.title LIKE ? OR c.company LIKE ? OR p.name LIKE ?)')
    const like = `%${q.q}%`
    args.push(like, like, like, like)
  }
  const sql = `${listSelect} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY CASE WHEN d.status = 'brouillon' THEN 0 ELSE 1 END, coalesce(d.issue_date, d.created_at) DESC, d.id DESC`
  const { results } = await c.env.DB.prepare(sql).bind(...args).all()
  return c.json(results)
})

documents.get('/summary', async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT
       coalesce(sum(CASE WHEN d.type = 'facture' AND d.status IN ('envoyee', 'partiellement_payee') THEN d.total_cents - ${paidSql} END), 0) AS unpaid_cents,
       coalesce(sum(CASE WHEN d.type = 'facture' AND d.status IN ('envoyee', 'partiellement_payee') AND d.due_date < date('now') THEN d.total_cents - ${paidSql} END), 0) AS overdue_cents,
       count(CASE WHEN d.type = 'facture' AND d.status IN ('envoyee', 'partiellement_payee') AND d.due_date < date('now') THEN 1 END) AS overdue_count,
       coalesce(sum(CASE WHEN d.type = 'devis' AND d.status = 'envoye' THEN d.total_cents END), 0) AS pending_quotes_cents,
       count(CASE WHEN d.type = 'devis' AND d.status = 'envoye' THEN 1 END) AS pending_quotes_count,
       count(CASE WHEN d.status = 'brouillon' THEN 1 END) AS drafts_count
     FROM documents d`,
  ).first()
  const paid = await c.env.DB.prepare(
    `SELECT coalesce(sum(amount_cents), 0) AS cents FROM payments WHERE paid_on >= date('now', 'start of year')`,
  ).first<{ cents: number }>()
  return c.json({ ...row, paid_ytd_cents: paid?.cents ?? 0 })
})

documents.get('/:id{[0-9]+}', async (c) => {
  const doc = await loadDocument(c.env.DB, Number(c.req.param('id')))
  return doc ? c.json(doc) : c.json({ error: 'Introuvable' }, 404)
})

documents.post('/', async (c) => {
  const body = await c.req.json<Record<string, unknown> & { type?: DocType; lines?: LineInput[] }>()
  if (body.type !== 'devis' && body.type !== 'facture') return c.json({ error: 'Type invalide' }, 400)
  const fields = pickFields(body)
  if (!fields.project_id) return c.json({ error: 'Choisis un projet' }, 400)
  const s = await getSettings(c.env.DB)
  const id = await createDraft(c.env.DB, s, body.type, fields, cleanLines(body.lines ?? []), c.get('user').id)
  return c.json({ id }, 201)
})

documents.patch('/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'))
  const doc = await c.env.DB.prepare('SELECT status, taxable FROM documents WHERE id = ?').bind(id).first<{ status: string; taxable: number }>()
  if (!doc) return c.json({ error: 'Introuvable' }, 404)
  if (doc.status !== 'brouillon') return c.json({ error: 'Un document envoyé ne peut plus être modifié. Duplique-le pour en faire une nouvelle version.' }, 409)
  const body = await c.req.json<Record<string, unknown> & { lines?: LineInput[] }>()
  const fields = pickFields(body)
  if (Object.keys(fields).length) {
    await c.env.DB.prepare(`UPDATE documents SET ${Object.keys(fields).map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
      .bind(...Object.values(fields), id)
      .run()
  }
  const taxable = 'taxable' in fields ? fields.taxable === 1 : doc.taxable === 1
  if (body.lines) await writeLines(c.env.DB, id, cleanLines(body.lines), taxable)
  else if ('taxable' in fields) {
    const { results } = await c.env.DB.prepare('SELECT kind, amount_cents FROM document_lines WHERE document_id = ?').bind(id).all<{ kind: string; amount_cents: number }>()
    const t = computeTotals(results, taxable)
    await c.env.DB.prepare('UPDATE documents SET subtotal_cents = ?, gst_cents = ?, qst_cents = ?, total_cents = ? WHERE id = ?')
      .bind(t.subtotal_cents, t.gst_cents, t.qst_cents, t.total_cents, id)
      .run()
  }
  return c.json({ ok: true })
})

/** Attribution interne Julien / Manon : modifiable à tout moment, même après l'envoi. */
documents.patch('/:id{[0-9]+}/attribution', async (c) => {
  const id = Number(c.req.param('id'))
  const { lines } = await c.req.json<{ lines: { id: number; julien_pct: number }[] }>()
  await c.env.DB.batch(
    lines.map((l) =>
      c.env.DB.prepare('UPDATE document_lines SET julien_pct = ? WHERE id = ? AND document_id = ?')
        .bind(Math.min(100, Math.max(0, Math.round(Number(l.julien_pct)))), l.id, id),
    ),
  )
  return c.json({ ok: true })
})

documents.delete('/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'))
  const doc = await c.env.DB.prepare('SELECT status FROM documents WHERE id = ?').bind(id).first<{ status: string }>()
  if (!doc) return c.json({ error: 'Introuvable' }, 404)
  if (doc.status !== 'brouillon') return c.json({ error: 'Seul un brouillon peut être supprimé. Une facture envoyée peut être annulée.' }, 409)
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM document_lines WHERE document_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM documents WHERE id = ?').bind(id),
  ])
  return c.json({ ok: true })
})

/** Factures : H1Y-2026-009 (compteur par année). Devis : H1Y-DV-0001 (suite continue, comme les notes de frais). */
export function formatNumber(type: DocType, year: number, n: number) {
  return type === 'devis' ? `H1Y-DV-${String(n).padStart(4, '0')}` : `H1Y-${year}-${String(n).padStart(3, '0')}`
}
/** Les devis ont un seul compteur (année 0) ; les factures, un par année. */
const counterYear = (type: DocType, year: number) => (type === 'devis' ? 0 : year)

/** Prochains numéros (affichés et réglables dans Paramètres). */
documents.get('/counters', async (c) => {
  const year = new Date().getFullYear()
  const { results } = await c.env.DB.prepare(
    "SELECT type, value FROM doc_counters WHERE (type = 'facture' AND year = ?) OR (type IN ('devis', 'note_frais') AND year = 0)",
  )
    .bind(year)
    .all<{ type: string; value: number }>()
  const v = (t: string) => results.find((r) => r.type === t)?.value ?? 0
  return c.json({
    year,
    facture: { next: v('facture') + 1, preview: formatNumber('facture', year, v('facture') + 1) },
    devis: { next: v('devis') + 1, preview: formatNumber('devis', year, v('devis') + 1) },
    note_frais: { next: v('note_frais') + 1, preview: `H1Y-NF-${String(v('note_frais') + 1).padStart(4, '0')}` },
  })
})

documents.put('/counters', async (c) => {
  const body = await c.req.json<{ facture?: number; devis?: number; note_frais?: number }>()
  const year = new Date().getFullYear()
  const stmts = (['facture', 'devis', 'note_frais'] as const)
    .filter((t) => Number.isInteger(body[t]) && (body[t] as number) >= 1)
    .map((t) =>
      c.env.DB.prepare(
        `INSERT INTO doc_counters (type, year, value) VALUES (?, ?, ?) ON CONFLICT(type, year) DO UPDATE SET value = excluded.value`,
      ).bind(t, t === 'facture' ? year : 0, (body[t] as number) - 1),
    )
  if (stmts.length) await c.env.DB.batch(stmts)
  return c.json({ ok: true })
})

/** Envoi : attribue le numéro (H1Y-2027-01 / H1Y-DV-0001), fige les coordonnées, crée le lien client. */
documents.post('/:id{[0-9]+}/send', async (c) => {
  const id = Number(c.req.param('id'))
  const db = c.env.DB
  const { sent_on } = await c.req.json<{ sent_on?: string }>().catch(() => ({ sent_on: undefined }))
  const doc = await db
    .prepare('SELECT d.*, p.client_id FROM documents d JOIN projects p ON p.id = d.project_id WHERE d.id = ?')
    .bind(id)
    .first<{ type: DocType; status: string; number: string | null; client_id: number; issue_date: string | null; total_cents: number }>()
  if (!doc) return c.json({ error: 'Introuvable' }, 404)
  if (doc.status !== 'brouillon') return c.json({ error: 'Déjà envoyé' }, 409)
  const lineCount = await db.prepare(`SELECT count(*) AS n FROM document_lines WHERE document_id = ? AND kind = 'item'`).bind(id).first<{ n: number }>()
  if (!lineCount?.n) return c.json({ error: 'Ajoute au moins une ligne avant d’envoyer.' }, 400)

  const issue = doc.issue_date ?? today()
  const year = Number(issue.slice(0, 4))
  // Format : H1Y-DV-0001 pour les devis (suite continue), H1Y-2026-01 pour les factures (suite de Wave).
  // Si un numéro existe déjà (ex. importé de Wave), on passe au suivant.
  let number = ''
  for (let tries = 0; tries < 50; tries++) {
    const counter = await db
      .prepare(`INSERT INTO doc_counters (type, year, value) VALUES (?, ?, 1)
                ON CONFLICT(type, year) DO UPDATE SET value = value + 1 RETURNING value`)
      .bind(doc.type, counterYear(doc.type, year))
      .first<{ value: number }>()
    number = formatNumber(doc.type, year, counter!.value)
    const taken = await db.prepare('SELECT 1 FROM documents WHERE number = ?').bind(number).first()
    if (!taken) break
  }
  const [s, client] = await Promise.all([getSettings(db), db.prepare('SELECT * FROM clients WHERE id = ?').bind(doc.client_id).first()])
  await db
    .prepare(
      `UPDATE documents SET number = ?, status = ?, issue_date = ?, sent_at = ?, public_token = ?, seller = ?, bill_to = ?, updated_at = datetime('now') WHERE id = ?`,
    )
    .bind(number, doc.type === 'devis' ? 'envoye' : 'envoyee', issue, sent_on || today(), randomToken(), sellerSnapshot(s), billToSnapshot(client!), id)
    .run()
  return c.json({ ok: true, number })
})

documents.post('/:id{[0-9]+}/sent-date', async (c) => {
  const { sent_on } = await c.req.json<{ sent_on: string }>()
  await c.env.DB.prepare('UPDATE documents SET sent_at = ? WHERE id = ? AND status <> ?').bind(sent_on, Number(c.req.param('id')), 'brouillon').run()
  return c.json({ ok: true })
})

/** Changement de statut manuel : devis accepté / refusé / expiré, facture annulée. */
documents.post('/:id{[0-9]+}/status', async (c) => {
  const id = Number(c.req.param('id'))
  const { status, name } = await c.req.json<{ status: string; name?: string }>()
  const doc = await c.env.DB.prepare('SELECT type, status FROM documents WHERE id = ?').bind(id).first<{ type: DocType; status: string }>()
  if (!doc) return c.json({ error: 'Introuvable' }, 404)
  if (doc.status === 'brouillon') return c.json({ error: 'Envoie le document d’abord.' }, 409)
  const allowed = doc.type === 'devis' ? ['envoye', 'accepte', 'refuse', 'expire'] : ['annulee']
  if (!allowed.includes(status)) return c.json({ error: 'Statut invalide' }, 400)
  if (doc.type === 'facture') {
    const paid = await c.env.DB.prepare('SELECT count(*) AS n FROM payments WHERE document_id = ?').bind(id).first<{ n: number }>()
    if (paid?.n) return c.json({ error: 'Retire les paiements avant d’annuler la facture.' }, 409)
  }
  const accepted = status === 'accepte'
  await c.env.DB.prepare(
    `UPDATE documents SET status = ?, accepted_at = ?, accepted_name = ?, updated_at = datetime('now') WHERE id = ?`,
  )
    .bind(status, accepted ? new Date().toISOString() : null, accepted ? (name ?? `${c.get('user').name} (manuel)`) : null, id)
    .run()
  return c.json({ ok: true })
})

/** Devis → facture : totalité, acompte, solde ou partielle. Crée une facture brouillon. */
documents.post('/:id{[0-9]+}/invoice', async (c) => {
  const db = c.env.DB
  const id = Number(c.req.param('id'))
  const body = await c.req.json<{ mode: 'totalite' | 'acompte' | 'solde' | 'partielle'; pct?: number; line_ids?: number[] }>()
  const quote = await loadDocument(db, id)
  if (!quote || quote.type !== 'devis') return c.json({ error: 'Devis introuvable' }, 404)
  if (quote.status === 'brouillon') return c.json({ error: 'Envoie le devis avant de le facturer.' }, 409)
  const qLines = quote.lines as (CleanLine & { id: number })[]
  const ref = quote.number as string
  const pct = weightedPct(qLines)
  let lines: CleanLine[]

  const copy = (l: CleanLine & { id: number }): CleanLine => ({ ...l, source_line_id: l.kind === 'item' ? l.id : null })

  if (body.mode === 'totalite') {
    lines = qLines.map(copy)
  } else if (body.mode === 'acompte') {
    const p = Number(body.pct ?? quote.deposit_pct ?? 40)
    if (!(p > 0 && p <= 100)) return c.json({ error: 'Pourcentage invalide' }, 400)
    const amount = Math.round(((quote.subtotal_cents as number) * p) / 100)
    lines = cleanLines([{ description: `Acompte ${p} % — devis ${ref}`, details: (quote.title as string) ?? null, quantity: 1, unit_price_cents: amount, julien_pct: pct }])
  } else if (body.mode === 'solde') {
    const already = quote.invoiced_subtotal_cents
    const refs = (quote.invoices as { number: string | null; status: string }[])
      .filter((i) => i.status !== 'annulee' && i.status !== 'brouillon')
      .map((i) => i.number)
      .join(', ')
    lines = qLines.map(copy)
    if (already > 0) {
      lines.push(...cleanLines([{ description: `Moins : déjà facturé (${refs})`, quantity: 1, unit_price_cents: -already, julien_pct: pct }]))
    }
  } else if (body.mode === 'partielle') {
    const ids = new Set(body.line_ids ?? [])
    if (!ids.size) return c.json({ error: 'Choisis au moins une ligne.' }, 400)
    // Garde les sections qui contiennent au moins une ligne choisie.
    const picked: CleanLine[] = []
    let pendingSection: (CleanLine & { id: number }) | null = null
    for (const l of qLines) {
      if (l.kind === 'section') pendingSection = l
      else if (ids.has(l.id)) {
        if (pendingSection) (picked.push(copy(pendingSection)), (pendingSection = null))
        picked.push(copy(l))
      }
    }
    lines = picked
  } else return c.json({ error: 'Mode invalide' }, 400)

  const s = await getSettings(db)
  const invoiceId = await createDraft(
    db,
    s,
    'facture',
    {
      project_id: quote.project_id,
      title: quote.title,
      taxable: quote.taxable,
      source_quote_id: id,
      invoice_mode: body.mode,
    },
    lines,
    c.get('user').id,
  )
  return c.json({ id: invoiceId }, 201)
})

documents.post('/:id{[0-9]+}/duplicate', async (c) => {
  const db = c.env.DB
  const src = await loadDocument(db, Number(c.req.param('id')))
  if (!src) return c.json({ error: 'Introuvable' }, 404)
  const s = await getSettings(db)
  const id = await createDraft(
    db,
    s,
    src.type,
    { project_id: src.project_id, title: src.title, taxable: src.taxable, show_legal_footer: src.show_legal_footer, deposit_pct: src.deposit_pct, notes: src.notes, terms: src.terms },
    (src.lines as CleanLine[]).map((l) => ({ ...l, source_line_id: null })),
    c.get('user').id,
  )
  return c.json({ id }, 201)
})

/* Paiements */

documents.post('/:id{[0-9]+}/payments', async (c) => {
  const id = Number(c.req.param('id'))
  const body = await c.req.json<{ paid_on?: string; amount_cents?: number; method?: string; note?: string }>()
  const doc = await c.env.DB.prepare('SELECT type, status FROM documents WHERE id = ?').bind(id).first<{ type: DocType; status: string }>()
  if (!doc || doc.type !== 'facture') return c.json({ error: 'Facture introuvable' }, 404)
  if (doc.status === 'brouillon' || doc.status === 'annulee') return c.json({ error: 'La facture doit être envoyée.' }, 409)
  const amount = Math.round(Number(body.amount_cents))
  if (!(amount > 0)) return c.json({ error: 'Montant invalide' }, 400)
  const methods = ['interac', 'depot_direct', 'cheque', 'carte', 'comptant', 'autre']
  await c.env.DB.prepare('INSERT INTO payments (document_id, paid_on, amount_cents, method, note) VALUES (?, ?, ?, ?, ?)')
    .bind(id, body.paid_on || today(), amount, methods.includes(body.method ?? '') ? body.method : 'autre', body.note?.trim() || null)
    .run()
  await refreshInvoiceStatus(c.env.DB, id)
  return c.json({ ok: true }, 201)
})

documents.delete('/:id{[0-9]+}/payments/:pid{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'))
  await c.env.DB.prepare('DELETE FROM payments WHERE id = ? AND document_id = ?').bind(Number(c.req.param('pid')), id).run()
  await refreshInvoiceStatus(c.env.DB, id)
  return c.json({ ok: true })
})

/* ------------------------------------------------------------------ */
/* Lien client (public, sans connexion)                                */
/* ------------------------------------------------------------------ */

export const publicDocs = new Hono<AppEnv>()

async function loadPublic(db: D1Database, token: string) {
  const doc = await db.prepare('SELECT id FROM documents WHERE public_token = ? AND status <> ?').bind(token, 'brouillon').first<{ id: number }>()
  if (!doc) return null
  const full = await loadDocument(db, doc.id)
  if (!full) return null
  // On ne montre jamais l'attribution interne ni les infos internes au client.
  const lines = (full.lines as Record<string, unknown>[]).map(({ julien_pct: _j, source_line_id: _s, document_id: _d, ...rest }) => rest)
  const pick = [
    'id', 'type', 'number', 'status', 'title', 'issue_date', 'due_date', 'valid_until', 'taxable', 'deposit_pct',
    'subtotal_cents', 'gst_cents', 'qst_cents', 'total_cents', 'paid_cents', 'balance_cents', 'notes', 'terms',
    'seller', 'bill_to', 'accepted_at', 'accepted_name', 'show_legal_footer',
  ] as const
  return { ...Object.fromEntries(pick.map((k) => [k, (full as Record<string, unknown>)[k]])), lines }
}

publicDocs.get('/:token', async (c) => {
  const doc = await loadPublic(c.env.DB, c.req.param('token'))
  return doc ? c.json(doc) : c.json({ error: 'Document introuvable' }, 404)
})

publicDocs.post('/:token/accept', async (c) => {
  const { name } = await c.req.json<{ name?: string }>()
  if (!name?.trim()) return c.json({ error: 'Écris ton nom pour accepter.' }, 400)
  const res = await c.env.DB.prepare(
    `UPDATE documents SET status = 'accepte', accepted_at = ?, accepted_name = ?, accepted_ip = ?, updated_at = datetime('now')
     WHERE public_token = ? AND type = 'devis' AND status = 'envoye'`,
  )
    .bind(new Date().toISOString(), name.trim().slice(0, 120), c.req.header('cf-connecting-ip') ?? null, c.req.param('token'))
    .run()
  if (!res.meta.changes) return c.json({ error: 'Ce devis ne peut plus être accepté.' }, 409)
  return c.json(await loadPublic(c.env.DB, c.req.param('token')))
})
