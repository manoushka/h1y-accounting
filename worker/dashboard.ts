import { Hono } from 'hono'
import type { AppEnv } from './types'
import { addPeriod, generateRecurring, nextDue } from './expenses'
import { costs, encaissements, finances, taxReport, type Range } from './finances'
import { getSettings } from './settings'

/* ------------------------------------------------------------------ */
/* Tableau de bord : gains et dépenses de l'année, prévu, à faire,     */
/* comptes des associés et ce qu'il faut garder de côté.              */
/* Montants hors taxes, sauf les montants dus (factures, pigistes).   */
/* ------------------------------------------------------------------ */

type Severity = 'retard' | 'bientot' | 'a_prevoir'
type Todo = { severity: Severity; title: string; detail: string; amount_cents?: number; to: string; sort: string }

const todayMtl = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400_000)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate() // m : 1-12
const ym = (d: string) => d.slice(0, 7)
const monthStart = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-01`
const monthEnd = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-${lastDay(y, m)}`
const shiftMonth = (y: number, m: number, n: number) => {
  const t = y * 12 + (m - 1) + n
  return [Math.floor(t / 12), (t % 12) + 1] as const
}
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const dateFr = (d: string) => `${Number(d.slice(8, 10)) === 1 ? '1er' : Number(d.slice(8, 10))} ${MOIS_LONG[Number(d.slice(5, 7)) - 1]}`
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`

/** Périodes de déclaration TPS/TVQ d'une année, avec leur date limite. */
function taxPeriods(freq: string, year: number) {
  const out: { from: string; to: string; label: string; deadline: string }[] = []
  const deadlineAfter = (y: number, m: number, months: number) => {
    const [dy, dm] = shiftMonth(y, m, months)
    return monthEnd(dy, dm)
  }
  if (freq === 'mensuelle') {
    for (let m = 1; m <= 12; m++) out.push({ from: monthStart(year, m), to: monthEnd(year, m), label: `${MOIS_LONG[m - 1]} ${year}`, deadline: deadlineAfter(year, m, 1) })
  } else if (freq === 'annuelle') {
    out.push({ from: `${year}-01-01`, to: `${year}-12-31`, label: `année ${year}`, deadline: deadlineAfter(year, 12, 3) })
  } else {
    for (let q = 1; q <= 4; q++) {
      const m = q * 3
      out.push({ from: monthStart(year, m - 2), to: monthEnd(year, m), label: `${q === 1 ? '1er' : `${q}e`} trimestre`, deadline: deadlineAfter(year, m, 1) })
    }
  }
  return out
}

export const dashboard = new Hono<AppEnv>()

dashboard.get('/', async (c) => {
  const db = c.env.DB
  const me = c.get('user')
  await generateRecurring(db)
  const today = todayMtl()
  const Y = Number(today.slice(0, 4))
  const M = Number(today.slice(5, 7))
  const year: Range = { from: `${Y}-01-01`, to: `${Y}-12-31` }
  const s = await getSettings(db)

  // Graphique : 12 derniers mois + le mois prochain.
  const [fy, fm] = shiftMonth(Y, M, -11)
  const [ny, nm] = shiftMonth(Y, M, 1)
  const chartRange: Range = { from: monthStart(fy, fm), to: monthEnd(Y, M) }

  const [encYear, cstYear, encChart, cstChart, openInvoices, drafts, quotes, accepted, freelance, reports, missing, filings, first, partnersRes] = await Promise.all([
    encaissements(db, year),
    costs(db, year),
    encaissements(db, chartRange),
    costs(db, chartRange),
    db
      .prepare(
        `SELECT d.id, d.number, d.issue_date, d.due_date, d.subtotal_cents, d.total_cents, c.company,
           d.total_cents - COALESCE((SELECT sum(amount_cents) FROM payments p WHERE p.document_id = d.id), 0) AS balance_cents
         FROM documents d JOIN projects pr ON pr.id = d.project_id JOIN clients c ON c.id = pr.client_id
         WHERE d.type = 'facture' AND d.status IN ('envoyee', 'partiellement_payee')`,
      )
      .all<{ id: number; number: string; issue_date: string; due_date: string | null; subtotal_cents: number; total_cents: number; company: string; balance_cents: number }>(),
    db
      .prepare(
        `SELECT d.id, d.type, d.title, d.created_at, d.issue_date, d.total_cents, c.company
         FROM documents d JOIN projects pr ON pr.id = d.project_id JOIN clients c ON c.id = pr.client_id
         WHERE d.status = 'brouillon' ORDER BY d.created_at`,
      )
      .all<{ id: number; type: string; title: string | null; created_at: string; issue_date: string | null; total_cents: number; company: string }>(),
    db
      .prepare(
        `SELECT d.id, d.number, d.valid_until, d.sent_at, d.total_cents, c.company
         FROM documents d JOIN projects pr ON pr.id = d.project_id JOIN clients c ON c.id = pr.client_id
         WHERE d.type = 'devis' AND d.status = 'envoye'`,
      )
      .all<{ id: number; number: string; valid_until: string | null; sent_at: string | null; total_cents: number; company: string }>(),
    db
      .prepare(
        `SELECT d.id, d.number, c.company,
           d.subtotal_cents - COALESCE((SELECT sum(i.subtotal_cents) FROM documents i WHERE i.source_quote_id = d.id AND i.status NOT IN ('brouillon', 'annulee')), 0) AS remaining_cents
         FROM documents d JOIN projects pr ON pr.id = d.project_id JOIN clients c ON c.id = pr.client_id
         WHERE d.type = 'devis' AND d.status = 'accepte'`,
      )
      .all<{ id: number; number: string; company: string; remaining_cents: number }>(),
    db
      .prepare(
        `SELECT e.id, e.date, e.due_date, e.subtotal_cents, e.total_cents, col.name
         FROM expenses e LEFT JOIN collaborators col ON col.id = e.collaborator_id
         WHERE e.type = 'pigiste' AND e.status = 'a_payer'`,
      )
      .all<{ id: number; date: string; due_date: string | null; subtotal_cents: number; total_cents: number; name: string | null }>(),
    db
      .prepare(
        `SELECT r.id, r.number, r.status, r.user_id, u.name,
           (SELECT COALESCE(sum(total_cents), 0) FROM expenses e WHERE e.expense_report_id = r.id) AS total_cents
         FROM expense_reports r JOIN users u ON u.id = r.user_id WHERE r.status IN ('soumise', 'approuvee')`,
      )
      .all<{ id: number; number: string; status: string; user_id: number; name: string; total_cents: number }>(),
    db
      .prepare(
        `SELECT count(*) AS n FROM expenses
         WHERE file_url IS NULL AND type <> 'kilometrage' AND date BETWEEN ? AND ? AND date <= ?`,
      )
      .bind(year.from, year.to, today)
      .first<{ n: number }>(),
    db.prepare('SELECT period_from, period_to FROM tax_filings').all<{ period_from: string; period_to: string }>(),
    db
      .prepare(
        `SELECT min(d) AS d FROM (
           SELECT min(issue_date) AS d FROM documents WHERE type = 'facture' AND status NOT IN ('brouillon', 'annulee')
           UNION ALL SELECT min(date) FROM expenses)`,
      )
      .first<{ d: string | null }>(),
    finances.request(`/partners?from=${year.from}&to=${year.to}`, undefined, c.env),
  ])

  /* ---------- Chiffres de l'année ---------- */
  const gains = encYear.reduce((a, p) => a + p.ht_cents, 0)
  const spent = cstYear.reduce((a, x) => a + x.cost_cents, 0)
  const net = gains - spent
  const htDue = (i: { balance_cents: number; subtotal_cents: number; total_cents: number }) =>
    i.total_cents ? Math.round((i.balance_cents * i.subtotal_cents) / i.total_cents) : i.balance_cents
  const upcoming = openInvoices.results.reduce((a, i) => a + htDue(i), 0)

  /* ---------- Graphique ---------- */
  const months: { key: string; label: string; current: boolean; future: boolean; in_cents: number; out_cents: number; in_forecast_cents: number; out_forecast_cents: number }[] = []
  for (let k = 0; k < 13; k++) {
    const [y, m] = shiftMonth(fy, fm, k)
    const key = `${y}-${String(m).padStart(2, '0')}`
    months.push({ key, label: m === 1 && y !== Y ? `${MOIS[0]} ${String(y).slice(2)}` : MOIS[m - 1], current: y === Y && m === M, future: y * 12 + m > Y * 12 + M, in_cents: 0, out_cents: 0, in_forecast_cents: 0, out_forecast_cents: 0 })
  }
  const bucket = (d: string) => months.find((x) => x.key === ym(d))
  const curKey = `${Y}-${String(M).padStart(2, '0')}`
  const forecastMonth = (d: string | null) => (!d || d < today || ym(d) < curKey ? curKey : ym(d))
  for (const p of encChart) { const b = bucket(p.paid_on); if (b) b.in_cents += p.ht_cents }
  for (const x of cstChart) { const b = bucket(x.date); if (b) b.out_cents += x.cost_cents }
  const terms = Number(s.payment_terms_days ?? 30)
  for (const i of openInvoices.results) {
    const due = i.due_date ?? addDays(i.issue_date, terms)
    const b = months.find((x) => x.key === forecastMonth(due)); if (b) b.in_forecast_cents += htDue(i)
  }
  for (const f of freelance.results) { const b = months.find((x) => x.key === forecastMonth(f.due_date)); if (b) b.out_forecast_cents += f.subtotal_cents }
  // Abonnements : prochaines échéances jusqu'à la fin du mois prochain.
  const horizon = monthEnd(ny, nm)
  const { results: subs } = await db.prepare("SELECT * FROM expenses WHERE recurrence IS NOT NULL AND recurrence_active = 1 AND type = 'depense'").all<Record<string, unknown>>()
  for (const t of subs) {
    const due = await nextDue(db, t)
    if (!due) continue
    const amount = t.next_subtotal_cents != null && t.currency !== 'USD' ? Number(t.next_subtotal_cents) : Number(due.latest.subtotal_cents) || 0
    let d = due.date
    for (let guard = 0; d <= horizon && guard < 3; guard++) {
      const b = months.find((x) => x.key === forecastMonth(d)); if (b) b.out_forecast_cents += amount
      d = addPeriod(d, t.recurrence as 'mensuelle' | 'annuelle', due.anchor)
    }
  }

  /* ---------- À faire ---------- */
  const todos: Todo[] = []
  for (const i of openInvoices.results) {
    const due = i.due_date ?? addDays(i.issue_date, terms)
    if (due < today) {
      const n = days(due, today)
      todos.push({ severity: 'retard', title: `${i.number} en retard`, detail: `${i.company} · échue depuis ${plural(n, 'jour')}`, amount_cents: i.balance_cents, to: `/factures/${i.id}`, sort: due })
    }
  }
  for (const f of freelance.results) {
    const due = f.due_date
    const sev: Severity = due && due < today ? 'retard' : due && days(today, due) <= 14 ? 'bientot' : 'a_prevoir'
    todos.push({
      severity: sev,
      title: 'Pigiste à payer',
      detail: `${f.name ?? 'Pigiste'} · ${due ? (due < today ? `échue depuis ${plural(days(due, today), 'jour')}` : `d’ici le ${dateFr(due)}`) : 'sans échéance'}`,
      amount_cents: f.total_cents,
      to: '/depenses?onglet=pigistes',
      sort: due ?? f.date,
    })
  }
  for (const d of drafts.results) {
    const inv = d.type === 'facture'
    todos.push({
      severity: inv ? 'bientot' : 'a_prevoir',
      title: inv ? 'Facture à envoyer' : 'Devis à envoyer',
      detail: `${d.company} · brouillon du ${dateFr(d.created_at.slice(0, 10))}`,
      amount_cents: d.total_cents,
      to: `/${inv ? 'factures' : 'devis'}/${d.id}`,
      sort: d.created_at,
    })
  }
  for (const q of quotes.results) {
    if (q.valid_until && q.valid_until < today) todos.push({ severity: 'bientot', title: `${q.number} expiré`, detail: `${q.company} · sans réponse`, amount_cents: q.total_cents, to: `/devis/${q.id}`, sort: q.valid_until })
    else if (q.valid_until && days(today, q.valid_until) <= 7) todos.push({ severity: 'bientot', title: `${q.number} expire bientôt`, detail: `${q.company} · dans ${plural(days(today, q.valid_until), 'jour')}`, amount_cents: q.total_cents, to: `/devis/${q.id}`, sort: q.valid_until })
    else if (q.sent_at && days(q.sent_at.slice(0, 10), today) >= 14) todos.push({ severity: 'a_prevoir', title: `${q.number} sans réponse`, detail: `${q.company} · envoyé il y a ${plural(days(q.sent_at.slice(0, 10), today), 'jour')}`, amount_cents: q.total_cents, to: `/devis/${q.id}`, sort: q.sent_at })
  }
  for (const a of accepted.results) {
    if (a.remaining_cents > 0) todos.push({ severity: 'bientot', title: 'Devis accepté à facturer', detail: `${a.company} · ${a.number}`, amount_cents: a.remaining_cents, to: `/devis/${a.id}`, sort: today })
  }
  for (const r of reports.results) {
    if (r.status === 'soumise' && r.user_id !== me.id) todos.push({ severity: 'bientot', title: 'Note de frais à approuver', detail: `${r.number} · soumise par ${r.name}`, amount_cents: r.total_cents, to: `/notes-de-frais/${r.id}`, sort: today })
    if (r.status === 'approuvee') todos.push({ severity: 'a_prevoir', title: 'Note de frais à rembourser', detail: `${r.number} · ${r.name}`, amount_cents: r.total_cents, to: `/notes-de-frais/${r.id}`, sort: today })
  }
  if (missing?.n) todos.push({ severity: 'a_prevoir', title: plural(missing.n, 'reçu manquant').replace('reçu manquants', 'reçus manquants'), detail: `Dépenses ${Y} sans pièce jointe`, to: '/depenses', sort: today })

  // TPS/TVQ : périodes non déclarées (terminées) et période en cours.
  const filed = new Set(filings.results.map((f) => `${f.period_from}|${f.period_to}`))
  const freq = s.tax_filing_frequency ?? 'trimestrielle'
  const since = first?.d ?? year.from
  const periods = [...taxPeriods(freq, Y - 1), ...taxPeriods(freq, Y)].filter((p) => p.to >= since && p.from <= today && !filed.has(`${p.from}|${p.to}`))
  const taxes = await Promise.all(periods.map((p) => taxReport(db, { from: p.from, to: p.to < today ? p.to : today })))
  let taxDue = 0
  const taxLines: { label: string; deadline: string; amount_cents: number; ended: boolean }[] = []
  periods.forEach((p, k) => {
    const amount = taxes[k].net.gst_cents + taxes[k].net.qst_cents
    taxDue += Math.max(0, amount)
    const ended = p.to < today
    taxLines.push({ label: p.label, deadline: p.deadline, amount_cents: amount, ended })
    todos.push({
      severity: ended ? (p.deadline < today ? 'retard' : 'bientot') : 'a_prevoir',
      title: `TPS/TVQ du ${p.label}`,
      detail: ended && p.deadline < today ? `Date limite dépassée (${dateFr(p.deadline)})` : `À produire d’ici le ${dateFr(p.deadline)}`,
      amount_cents: amount,
      to: '/rapports?rapport=taxes',
      sort: p.deadline,
    })
  })

  const rank: Record<Severity, number> = { retard: 0, bientot: 1, a_prevoir: 2 }
  todos.sort((a, b) => rank[a.severity] - rank[b.severity] || a.sort.localeCompare(b.sort))

  /* ---------- À garder de côté ---------- */
  const rate = Number(String(s.corp_tax_rate ?? '20.5').replace(',', '.')) || 0
  const incomeTax = Math.round((Math.max(0, net) * rate) / 100)

  const partners = (await partnersRes.json()) as { partners: unknown[] }

  return c.json({
    today,
    year: Y,
    totals: { gains_cents: gains, spent_cents: spent, net_cents: net, margin_pct: gains ? Math.round((net / gains) * 100) : null, upcoming_cents: upcoming, upcoming_count: openInvoices.results.length },
    months,
    todos: todos.map(({ sort: _s, ...t }) => t),
    partners: partners.partners,
    set_aside: {
      taxes_cents: taxDue,
      tax_periods: taxLines,
      income_tax_cents: incomeTax,
      income_tax_rate: rate,
      total_cents: taxDue + incomeTax,
    },
  })
})
