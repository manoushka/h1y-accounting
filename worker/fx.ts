/* ------------------------------------------------------------------ */
/* Taux de change : Banque du Canada (API Valet, gratuite)            */
/* ------------------------------------------------------------------ */

const shiftDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * Taux 1 USD → CAD du jour (ou du dernier jour ouvrable avant, la Banque ne publie pas
 * les fins de semaine ni les jours fériés). Mis en cache. Renvoie null si indisponible.
 */
export async function usdCadRate(db: D1Database, date: string): Promise<number | null> {
  const cached = await db
    .prepare("SELECT rate FROM fx_rates WHERE currency = 'USD' AND date <= ? AND date >= ? ORDER BY date DESC LIMIT 1")
    .bind(date, shiftDays(date, -7))
    .first<{ rate: number }>()
  if (cached && (await db.prepare("SELECT 1 FROM fx_rates WHERE currency = 'USD' AND date = ?").bind(date).first())) return cached.rate
  try {
    const url = `https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?start_date=${shiftDays(date, -10)}&end_date=${date}`
    const res = await fetch(url, { headers: { accept: 'application/json' } })
    if (!res.ok) return cached?.rate ?? null
    const data = await res.json<{ observations?: { d: string; FXUSDCAD?: { v: string } }[] }>()
    const obs = (data.observations ?? []).filter((o) => o.FXUSDCAD?.v).sort((a, b) => a.d.localeCompare(b.d))
    if (!obs.length) return cached?.rate ?? null
    const stmts = obs.map((o) =>
      db.prepare("INSERT OR REPLACE INTO fx_rates (currency, date, rate) VALUES ('USD', ?, ?)").bind(o.d, Number(o.FXUSDCAD!.v)),
    )
    // Le taux retenu vaut aussi pour la date demandée (fin de semaine, férié).
    const rate = Number(obs[obs.length - 1].FXUSDCAD!.v)
    stmts.push(db.prepare("INSERT OR REPLACE INTO fx_rates (currency, date, rate) VALUES ('USD', ?, ?)").bind(date, rate))
    await db.batch(stmts)
    return rate
  } catch {
    return cached?.rate ?? null
  }
}

/** Convertit les montants d'origine en cents CAD. */
export function convert(fx: { sub: number; gst: number; qst: number; tip: number }, rate: number) {
  const r = (c: number) => Math.round(c * rate)
  const subtotal = r(fx.sub)
  const gst = r(fx.gst)
  const qst = r(fx.qst)
  const tip = r(fx.tip)
  return { subtotal_cents: subtotal, gst_cents: gst, qst_cents: qst, tip_cents: tip, total_cents: subtotal + gst + qst + tip }
}

/** Dépenses en USD encore sans taux (import, panne de l'API) : on les convertit. */
export async function convertPending(db: D1Database) {
  const { results } = await db
    .prepare("SELECT id, date, fx_subtotal_cents, fx_gst_cents, fx_qst_cents, fx_tip_cents FROM expenses WHERE currency = 'USD' AND fx_rate IS NULL LIMIT 50")
    .all<{ id: number; date: string; fx_subtotal_cents: number; fx_gst_cents: number; fx_qst_cents: number; fx_tip_cents: number }>()
  for (const e of results) {
    const rate = await usdCadRate(db, e.date)
    if (!rate) continue
    const c = convert({ sub: e.fx_subtotal_cents ?? 0, gst: e.fx_gst_cents ?? 0, qst: e.fx_qst_cents ?? 0, tip: e.fx_tip_cents ?? 0 }, rate)
    await db
      .prepare(
        "UPDATE expenses SET subtotal_cents = ?, gst_cents = ?, qst_cents = ?, tip_cents = ?, total_cents = ?, fx_rate = ?, fx_source = 'banque_du_canada' WHERE id = ?",
      )
      .bind(c.subtotal_cents, c.gst_cents, c.qst_cents, c.tip_cents, c.total_cents, rate, e.id)
      .run()
  }
}
