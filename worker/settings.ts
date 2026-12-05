import { Hono } from 'hono'
import type { AppEnv } from './types'

export const SETTING_KEYS = [
  'studio_name', 'address_line1', 'address_line2', 'city', 'province', 'postal_code', 'country',
  'neq', 'phone', 'email', 'website', 'gst_number', 'qst_number',
  'payment_terms_days', 'quote_validity_days', 'invoice_notes', 'quote_notes', 'quote_terms', 'invoice_terms', 'km_rate_cents', 'tax_filing_frequency', 'corp_tax_rate',
] as const

export type Settings = Partial<Record<(typeof SETTING_KEYS)[number], string | null>>

export async function getSettings(db: D1Database): Promise<Settings> {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string | null }>()
  return Object.fromEntries(results.map((r) => [r.key, r.value])) as Settings
}

export const settings = new Hono<AppEnv>()

settings.get('/', async (c) => c.json(await getSettings(c.env.DB)))

settings.put('/', async (c) => {
  const body = await c.req.json<Record<string, unknown>>()
  const stmts = SETTING_KEYS.filter((k) => k in body).map((k) => {
    const v = body[k] == null || String(body[k]).trim() === '' ? null : String(body[k]).trim()
    return c.env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v)
  })
  if (stmts.length) await c.env.DB.batch(stmts)
  return c.json(await getSettings(c.env.DB))
})
