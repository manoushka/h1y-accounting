import { provinces } from '@/lib/labels'

export type DocType = 'devis' | 'facture'

export type DocLine = {
  id?: number
  kind: 'item' | 'section'
  description: string
  details: string | null
  quantity: number
  unit: string | null
  unit_price_cents: number
  amount_cents: number
  julien_pct: number
}

export type Payment = { id: number; paid_on: string; amount_cents: number; method: string; note: string | null }

export type Party = {
  name?: string | null
  company?: string | null
  contact_name?: string | null
  address_line1?: string | null
  address_line2?: string | null
  city?: string | null
  province?: string | null
  postal_code?: string | null
  country?: string | null
  neq?: string | null
  phone?: string | null
  email?: string | null
  website?: string | null
  gst_number?: string | null
  qst_number?: string | null
}

export type DocSummary = {
  id: number
  type: DocType
  number: string | null
  status: string
  title: string | null
  issue_date: string | null
  due_date: string | null
  valid_until: string | null
  sent_at: string | null
  subtotal_cents: number
  total_cents: number
  paid_cents: number
  balance_cents: number
  project_id: number
  project_name: string
  client_id: number
  client_company: string
  client_code: string | null
  source_quote_id: number | null
}

export type DocFull = DocSummary & {
  taxable: number
  deposit_pct: number | null
  gst_cents: number
  qst_cents: number
  notes: string | null
  terms: string | null
  public_token: string | null
  show_legal_footer: number
  accepted_at: string | null
  accepted_name: string | null
  created_at: string
  seller: string | null
  bill_to: string | null
  lines: (DocLine & { id: number })[]
  payments: Payment[]
  client: Party & { id: number; company: string }
  invoices: DocSummary[]
  source_quote: { id: number; number: string | null; status: string } | null
  invoiced_subtotal_cents: number
  remaining_subtotal_cents: number
  split: { julien_cents: number; manon_cents: number; gross_julien_cents: number; gross_manon_cents: number; freelance_cents: number }
  freelance: { id: number; subtotal_cents: number; status: string; line_id: number; collaborator_name: string | null }[]
}

export const GST_RATE = 0.05
export const QST_RATE = 0.09975

export function totals(lines: Pick<DocLine, 'kind' | 'quantity' | 'unit_price_cents'>[], taxable: boolean) {
  const subtotal = lines.filter((l) => l.kind === 'item').reduce((s, l) => s + Math.round((Number(l.quantity) || 0) * l.unit_price_cents), 0)
  const gst = taxable ? Math.round(subtotal * GST_RATE) : 0
  const qst = taxable ? Math.round(subtotal * QST_RATE) : 0
  return { subtotal, gst, qst, total: subtotal + gst + qst }
}

export const docLabel = { devis: 'Devis', facture: 'Facture' } as const
export const docPath = { devis: '/devis', facture: '/factures' } as const

type Tone = 'default' | 'secondary' | 'outline' | 'muted' | 'success' | 'warning' | 'danger'

export function statusInfo(doc: Pick<DocSummary, 'type' | 'status' | 'due_date'>): { label: string; tone: Tone } {
  const overdue = doc.type === 'facture' && ['envoyee', 'partiellement_payee'].includes(doc.status) && !!doc.due_date && doc.due_date < new Date().toISOString().slice(0, 10)
  if (overdue) return { label: 'En retard', tone: 'danger' }
  const map: Record<string, { label: string; tone: Tone }> = {
    brouillon: { label: 'Brouillon', tone: 'muted' },
    envoye: { label: 'Envoyé', tone: 'outline' },
    accepte: { label: 'Accepté', tone: 'success' },
    refuse: { label: 'Refusé', tone: 'muted' },
    expire: { label: 'Expiré', tone: 'muted' },
    envoyee: { label: 'Envoyée', tone: 'outline' },
    partiellement_payee: { label: 'Paiement partiel', tone: 'warning' },
    payee: { label: 'Payée', tone: 'success' },
    annulee: { label: 'Annulée', tone: 'muted' },
  }
  return map[doc.status] ?? { label: doc.status, tone: 'outline' }
}

export const paymentMethods = {
  interac: 'Virement Interac',
  depot_direct: 'Dépôt direct',
  cheque: 'Chèque',
  carte: 'Carte de crédit',
  comptant: 'Comptant',
  autre: 'Autre',
} as const

/** Unités proposées. « forfait » n'apparaît pas sur le document. */
export const units = [
  { value: 'h', label: 'h' },
  { value: 'j', label: 'j' },
  { value: 'forfait', label: '–' },
] as const

export function unitOnDocument(unit: string | null | undefined) {
  return unit && unit !== 'forfait' ? unit : ''
}

export function formatDate(d: string | null | undefined, style: 'long' | 'short' = 'long') {
  if (!d) return ''
  const date = new Date(`${d.slice(0, 10)}T12:00:00`)
  return date.toLocaleDateString('fr-CA', style === 'long' ? { day: 'numeric', month: 'long', year: 'numeric' } : { year: 'numeric', month: '2-digit', day: '2-digit' })
}

export function formatQty(q: number) {
  return Number.isInteger(q) ? String(q) : q.toLocaleString('fr-CA', { maximumFractionDigits: 2 })
}

/**
 * Montant sur les documents, selon la maquette : décimales seulement si nécessaires,
 * et séparateur de milliers à partir de 5 chiffres (« 1350 $ », « 18 000 $ », « 1609,65 $ »).
 */
export function formatAmount(cents: number) {
  const neg = cents < 0
  const abs = Math.abs(cents)
  const whole = Math.floor(abs / 100)
  const dec = abs % 100
  const int = whole >= 10000 ? String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f') : String(whole)
  return `${neg ? '−' : ''}${int}${dec ? ',' + String(dec).padStart(2, '0') : ''}\u00a0$`
}

export function partyLines(p: Party | null | undefined) {
  if (!p) return []
  const na = !p.country || p.country === 'Canada' || p.country === 'États-Unis'
  const prov = p.province && p.province in provinces ? p.province : p.province
  const cityLine = na
    ? [p.city, [prov, p.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    : [[p.postal_code, p.city].filter(Boolean).join(' '), p.province].filter(Boolean).join(', ')
  return [p.address_line1, p.address_line2, cityLine, p.country && p.country !== 'Canada' ? p.country : null].filter(Boolean) as string[]
}

export const attributionOptions = [
  { value: 100, label: 'Julien' },
  { value: 0, label: 'Manon' },
  { value: 50, label: '50/50' },
]

export function attributionLabel(pct: number) {
  const f = (n: number) => n.toLocaleString('fr-CA', { maximumFractionDigits: 1 })
  return attributionOptions.find((o) => o.value === pct)?.label ?? `J ${f(pct)} % / M ${f(100 - pct)} %`
}

export const parseJson = <T,>(s: string | null | undefined): T | null => {
  if (!s) return null
  try {
    return JSON.parse(s) as T
  } catch {
    return null
  }
}
