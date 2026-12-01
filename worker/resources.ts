import { Hono } from 'hono'
import type { AppEnv } from './types'
import { backfillClientCodes } from './client-code'

type FieldType = 'text' | 'int' | 'bool'
type Fields = Record<string, { type: FieldType; required?: boolean; values?: readonly string[] }>

type Body = Record<string, unknown>

/** Garde uniquement les champs connus et les convertit au bon type. */
function clean(fields: Fields, body: Body, partial: boolean): { data: Record<string, unknown>; error?: string } {
  const data: Record<string, unknown> = {}
  for (const [key, spec] of Object.entries(fields)) {
    if (!(key in body)) {
      if (!partial && spec.required) return { data, error: `Champ requis : ${key}` }
      continue
    }
    let v = body[key]
    if (v === '' || v === undefined) v = null
    if (v !== null) {
      if (spec.type === 'int') {
        const n = Number(v)
        if (!Number.isInteger(n)) return { data, error: `Nombre invalide : ${key}` }
        v = n
      } else if (spec.type === 'bool') {
        v = v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0
      } else {
        v = String(v).trim()
        if (key === 'code') v = (v as string).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)
        if (v === '') v = null
      }
    }
    if (v !== null && spec.values && !spec.values.includes(String(v))) return { data, error: `Valeur invalide : ${key}` }
    if (v === null && spec.required) return { data, error: `Champ requis : ${key}` }
    data[key] = v
  }
  return { data }
}

type ResourceConfig = {
  table: string
  fields: Fields
  hasUpdatedAt?: boolean
  list: (db: D1Database, q: Record<string, string>) => D1PreparedStatement
  get: (db: D1Database, id: number) => D1PreparedStatement
  /** Requêtes qui comptent les éléments liés ; si l'une est > 0, la suppression est refusée. */
  usage: { sql: string; label: string }[]
  beforeList?: (db: D1Database) => Promise<void>
  afterWrite?: (db: D1Database) => Promise<void>
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function uniqueError(c: any, e: unknown) {
  const msg = String((e as Error)?.message ?? e)
  if (msg.includes('UNIQUE') && msg.includes('code')) return c.json({ error: 'Ce code client est déjà utilisé.' }, 409)
  throw e
}

export function resource(cfg: ResourceConfig) {
  const r = new Hono<AppEnv>()

  r.get('/', async (c) => {
    await cfg.beforeList?.(c.env.DB)
    const { results } = await cfg.list(c.env.DB, c.req.query()).all()
    return c.json(results)
  })

  r.get('/:id{[0-9]+}', async (c) => {
    const row = await cfg.get(c.env.DB, Number(c.req.param('id'))).first()
    return row ? c.json(row) : c.json({ error: 'Introuvable' }, 404)
  })

  r.post('/', async (c) => {
    const { data, error } = clean(cfg.fields, await c.req.json<Body>(), false)
    if (error) return c.json({ error }, 400)
    const cols = Object.keys(data)
    try {
      const row = await c.env.DB.prepare(
        `INSERT INTO ${cfg.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) RETURNING id`,
      )
        .bind(...Object.values(data))
        .first<{ id: number }>()
      await cfg.afterWrite?.(c.env.DB)
      return c.json(row, 201)
    } catch (e) {
      return uniqueError(c, e)
    }
  })

  r.patch('/:id{[0-9]+}', async (c) => {
    const { data, error } = clean(cfg.fields, await c.req.json<Body>(), true)
    if (error) return c.json({ error }, 400)
    const sets = Object.keys(data).map((k) => `${k} = ?`)
    if (cfg.hasUpdatedAt) sets.push("updated_at = datetime('now')")
    if (sets.length === 0) return c.json({ ok: true })
    try {
      const res = await c.env.DB.prepare(`UPDATE ${cfg.table} SET ${sets.join(', ')} WHERE id = ?`)
        .bind(...Object.values(data), Number(c.req.param('id')))
        .run()
      await cfg.afterWrite?.(c.env.DB)
      return res.meta.changes ? c.json({ ok: true }) : c.json({ error: 'Introuvable' }, 404)
    } catch (e) {
      return uniqueError(c, e)
    }
  })

  r.delete('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'))
    for (const u of cfg.usage) {
      const row = await c.env.DB.prepare(u.sql).bind(id).first<{ n: number }>()
      if (row && row.n > 0) return c.json({ error: `Impossible de supprimer : ${row.n} ${u.label} lié(s).` }, 409)
    }
    await c.env.DB.prepare(`DELETE FROM ${cfg.table} WHERE id = ?`).bind(id).run()
    return c.json({ ok: true })
  })

  return r
}

const like = (q?: string) => (q && q.trim() ? `%${q.trim()}%` : null)

const clientStats = `
  (SELECT coalesce(sum(d.total_cents - coalesce((SELECT sum(pa.amount_cents) FROM payments pa WHERE pa.document_id = d.id), 0)), 0)
     FROM documents d JOIN projects p ON p.id = d.project_id
     WHERE p.client_id = c.id AND d.type = 'facture' AND d.status IN ('envoyee', 'partiellement_payee')) AS outstanding_cents`

export const clients = resource({
  table: 'clients',
  hasUpdatedAt: true,
  beforeList: backfillClientCodes,
  afterWrite: backfillClientCodes,
  fields: {
    company: { type: 'text', required: true },
    code: { type: 'text' },
    contact_name: { type: 'text' },
    email: { type: 'text' },
    phone: { type: 'text' },
    website: { type: 'text' },
    language: { type: 'text', values: ['fr', 'en'] },
    address_line1: { type: 'text' },
    address_line2: { type: 'text' },
    city: { type: 'text' },
    province: { type: 'text' },
    postal_code: { type: 'text' },
    country: { type: 'text' },
    notes: { type: 'text' },
  },
  list: (db, q) =>
    db
      .prepare(
        `SELECT c.*, ${clientStats},
           (SELECT count(*) FROM projects p WHERE p.client_id = c.id) AS project_count
         FROM clients c
         WHERE ?1 IS NULL OR c.company LIKE ?1 OR c.contact_name LIKE ?1 OR c.email LIKE ?1
         ORDER BY c.company COLLATE NOCASE`,
      )
      .bind(like(q.q)),
  get: (db, id) =>
    db
      .prepare(
        `SELECT c.*, ${clientStats},
           (SELECT coalesce(sum(pa.amount_cents), 0)
              FROM payments pa JOIN documents d ON d.id = pa.document_id JOIN projects p ON p.id = d.project_id
              WHERE p.client_id = c.id AND pa.paid_on >= date('now', '-12 months')) AS paid_12m_cents,
           (SELECT coalesce(sum(d.total_cents), 0)
              FROM documents d JOIN projects p ON p.id = d.project_id
              WHERE p.client_id = c.id AND d.type = 'facture' AND d.status IN ('envoyee', 'partiellement_payee')
                AND d.due_date < date('now')) AS overdue_cents,
           (SELECT json_object('id', d.id, 'number', d.number, 'type', d.type, 'date', d.issue_date)
              FROM documents d JOIN projects p ON p.id = d.project_id
              WHERE p.client_id = c.id AND d.sent_at IS NOT NULL
              ORDER BY d.sent_at DESC LIMIT 1) AS last_sent
         FROM clients c WHERE c.id = ?`,
      )
      .bind(id),
  usage: [{ sql: 'SELECT count(*) AS n FROM projects WHERE client_id = ?', label: 'projet(s)' }],
})

const projectSelect = `SELECT p.*, c.company AS client_company, u.name AS owner_name
  FROM projects p
  JOIN clients c ON c.id = p.client_id
  LEFT JOIN users u ON u.id = p.owner_id`

export const projects = resource({
  table: 'projects',
  hasUpdatedAt: true,
  fields: {
    client_id: { type: 'int', required: true },
    name: { type: 'text', required: true },
    owner_id: { type: 'int' },
    status: { type: 'text', values: ['prospect', 'en_cours', 'livre', 'perdu'] },
    notion_url: { type: 'text' },
  },
  list: (db, q) =>
    db
      .prepare(
        `${projectSelect}
         WHERE (?1 IS NULL OR p.name LIKE ?1 OR c.company LIKE ?1)
           AND (?2 IS NULL OR p.status = ?2)
           AND (?3 IS NULL OR p.client_id = ?3)
         ORDER BY CASE p.status WHEN 'en_cours' THEN 0 WHEN 'prospect' THEN 1 WHEN 'livre' THEN 2 ELSE 3 END,
                  p.updated_at DESC`,
      )
      .bind(like(q.q), q.status || null, q.client_id ? Number(q.client_id) : null),
  get: (db, id) => db.prepare(`${projectSelect} WHERE p.id = ?`).bind(id),
  usage: [
    { sql: 'SELECT count(*) AS n FROM documents WHERE project_id = ?', label: 'devis ou facture(s)' },
    { sql: 'SELECT count(*) AS n FROM expenses WHERE project_id = ?', label: 'dépense(s)' },
  ],
})

export const collaborators = resource({
  table: 'collaborators',
  fields: {
    name: { type: 'text', required: true },
    kind: { type: 'text', values: ['autonome', 'societe'] },
    specialty: { type: 'text' },
    usual_rate: { type: 'text' },
    email: { type: 'text' },
    phone: { type: 'text' },
    postal_address: { type: 'text' },
    business_number: { type: 'text' },
    gst_number: { type: 'text' },
    qst_number: { type: 'text' },
    active: { type: 'bool' },
    notes: { type: 'text' },
  },
  list: (db, q) =>
    db
      .prepare(
        `SELECT c.*,
           (SELECT COALESCE(sum(total_cents), 0) FROM expenses e WHERE e.collaborator_id = c.id AND e.type = 'pigiste' AND e.status = 'a_payer') AS due_cents,
           (SELECT COALESCE(sum(subtotal_cents), 0) FROM expenses e WHERE e.collaborator_id = c.id AND e.type = 'pigiste' AND e.status = 'payee'
              AND substr(e.paid_on, 1, 4) = strftime('%Y', 'now')) AS paid_year_cents
         FROM collaborators c
         WHERE (?1 IS NULL OR c.name LIKE ?1 OR c.specialty LIKE ?1 OR c.email LIKE ?1)
           AND (?2 IS NULL OR c.active = ?2)
         ORDER BY c.active DESC, c.name COLLATE NOCASE`,
      )
      .bind(like(q.q), q.active === undefined || q.active === '' ? null : Number(q.active)),
  get: (db, id) => db.prepare('SELECT * FROM collaborators WHERE id = ?').bind(id),
  usage: [
    { sql: 'SELECT count(*) AS n FROM expenses WHERE collaborator_id = ?', label: 'facture(s) de pigiste' },
    { sql: 'SELECT count(*) AS n FROM planned_costs WHERE collaborator_id = ?', label: 'coût(s) prévu(s)' },
  ],
})
