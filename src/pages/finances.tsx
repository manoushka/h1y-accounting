import { useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Check, ChevronDown, ChevronRight, Download, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, NativeSelect } from '@/components/ui/input'
import { Sheet } from '@/components/ui/sheet'
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs'
import { EmptyState, ErrorText, Field, PageHeader } from '@/components/page'
import { api, useApi } from '@/lib/api'
import { formatDate } from '@/lib/documents'
import { toCents } from '@/lib/money'
import { cn, formatMoney } from '@/lib/utils'

/* ------------------------------------------------------------------ */
/* Période : année + trimestre / mois                                  */
/* ------------------------------------------------------------------ */

type Period = { from: string; to: string; label: string }
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

function toPeriod(year: number, slice: string): Period {
  if (slice.startsWith('T')) {
    const q = Number(slice.slice(1))
    const m1 = (q - 1) * 3 + 1
    return { from: iso(year, m1, 1), to: iso(year, m1 + 2, lastDay(year, m1 + 2)), label: `${slice} ${year} (${MONTHS[m1 - 1]} – ${MONTHS[m1 + 1]})` }
  }
  if (slice.startsWith('M')) {
    const m = Number(slice.slice(1))
    return { from: iso(year, m, 1), to: iso(year, m, lastDay(year, m)), label: `${MONTHS[m - 1]} ${year}` }
  }
  return { from: iso(year, 1, 1), to: iso(year, 12, 31), label: String(year) }
}

function usePeriod(defaultSlice = 'annee') {
  const [params, setParams] = useSearchParams()
  const now = new Date()
  const year = Number(params.get('annee')) || now.getFullYear()
  const slice = params.get('periode') ?? defaultSlice
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    next.set(k, v)
    setParams(next, { replace: true })
  }
  const picker = (
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect aria-label="Année" value={year} onChange={(e) => set('annee', e.target.value)} className="w-28">
        {[now.getFullYear() + 1, now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => <option key={y} value={y}>{y}</option>)}
      </NativeSelect>
      <NativeSelect aria-label="Période" value={slice} onChange={(e) => set('periode', e.target.value)} className="w-56">
        <option value="annee">Année entière</option>
        <optgroup label="Trimestres">
          {[1, 2, 3, 4].map((q) => <option key={q} value={`T${q}`}>{toPeriod(year, `T${q}`).label}</option>)}
        </optgroup>
        <optgroup label="Mois">
          {MONTHS.map((m, i) => <option key={m} value={`M${i + 1}`}>{m}</option>)}
        </optgroup>
      </NativeSelect>
    </div>
  )
  return { period: toPeriod(year, slice), year, picker }
}

/** Télécharge un CSV lisible par Excel / Numbers (point-virgule, montants à virgule). */
function downloadCsv(name: string, header: string[], rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v)
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '﻿' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
const amt = (c: number) => (c / 100).toFixed(2).replace('.', ',')

/* ------------------------------------------------------------------ */
/* Comptes associés                                                    */
/* ------------------------------------------------------------------ */

type Partner = {
  user_id: number
  code: 'julien' | 'manon'
  name: string
  revenue_cents: number
  freelance_cents: number
  expenses_cents: number
  withdrawals_cents: number
  contributions_cents: number
  balance_cents: number
  owed_by_company_cents: number
  advances_cents: number
}
type Encaissement = { payment_id: number; paid_on: string; document_id: number; number: string | null; title: string | null; client: string; ht_cents: number; julien_cents: number; manon_cents: number }
type Cost = { id: number; type: string; date: string; label: string; description: string | null; category: string | null; cost_cents: number; julien_cents: number; manon_cents: number; report_number: string | null }
type Movement = { id: number; date: string; user_id: number; user_name: string; type: 'retrait' | 'apport' | 'remboursement_note'; amount_cents: number; nature: string | null; note: string | null; report_number: string | null }
type PartnersData = {
  partners: Partner[]
  agency: { revenue_cents: number; freelance_cents: number; expenses_cents: number }
  detail: { revenue: Encaissement[]; costs: Cost[]; movements: Movement[] }
}

const natureLabel: Record<string, string> = {
  salaire: 'Salaire',
  dividende: 'Dividende',
  avance: 'Avance / prêt',
  remboursement_avance: 'Remboursement d’avance',
  autre: 'Autre',
}

export function PartnersPage() {
  const { period, picker } = usePeriod()
  const { data, error, reload } = useApi<PartnersData>(`/finances/partners?from=${period.from}&to=${period.to}`)
  const [open, setOpen] = useState<string | null>(null)
  const [moving, setMoving] = useState(false)
  const toggle = (k: string) => setOpen((o) => (o === k ? null : k))

  const rows: { key: string; label: string; sign: '+' | '−'; field: keyof Partner; hint: string }[] = [
    { key: 'revenue', label: 'Revenus encaissés', sign: '+', field: 'revenue_cents', hint: 'Paiements reçus des clients, hors taxes, selon l’imputation des lignes.' },
    { key: 'freelance', label: 'Pigistes', sign: '−', field: 'freelance_cents', hint: 'Factures de pigistes, hors taxes, selon leur imputation.' },
    { key: 'expenses', label: 'Dépenses', sign: '−', field: 'expenses_cents', hint: 'Dépenses de la compagnie et des notes de frais, hors taxes récupérables.' },
    { key: 'withdrawals', label: 'Retraits', sign: '−', field: 'withdrawals_cents', hint: 'Salaire, dividendes, avances versés par la compagnie.' },
    { key: 'contributions', label: 'Apports', sign: '+', field: 'contributions_cents', hint: 'Argent mis dans la compagnie, remboursements d’avances.' },
  ]

  const detail = (key: string): ReactNode => {
    if (!data) return null
    const d = data.detail
    if (key === 'revenue')
      return d.revenue.map((p) => (
        <DetailRow key={p.payment_id} date={p.paid_on} label={<Link className="underline" to={`/factures/${p.document_id}`}>{p.number}</Link>} sub={`${p.client}${p.title ? ` · ${p.title}` : ''}`} j={p.julien_cents} m={p.manon_cents} />
      ))
    if (key === 'freelance' || key === 'expenses')
      return d.costs
        .filter((x) => (key === 'freelance' ? x.type === 'pigiste' : x.type !== 'pigiste'))
        .map((x) => (
          <DetailRow key={x.id} date={x.date} label={x.label} sub={[x.category, x.description, x.report_number].filter(Boolean).join(' · ')} j={x.julien_cents} m={x.manon_cents} />
        ))
    const type = key === 'withdrawals' ? 'retrait' : 'apport'
    return d.movements
      .filter((m) => m.type === type)
      .map((m) => {
        const isJ = data.partners.find((p) => p.user_id === m.user_id)?.code === 'julien'
        return (
          <DetailRow
            key={m.id}
            date={m.date}
            label={natureLabel[m.nature ?? 'autre']}
            sub={m.note ?? ''}
            j={isJ ? m.amount_cents : 0}
            m={isJ ? 0 : m.amount_cents}
            action={
              <button
                type="button"
                aria-label="Supprimer le mouvement"
                className="text-muted-foreground hover:text-destructive"
                onClick={async () => {
                  if (!confirm('Supprimer ce mouvement ?')) return
                  await api(`/finances/movements/${m.id}`, { method: 'DELETE' })
                  reload()
                }}
              >
                <Trash2 className="size-3.5" />
              </button>
            }
          />
        )
      })
  }

  return (
    <>
      <PageHeader
        title="Comptes associés"
        description="Ce qui revient à chacun dans la compagnie. Outil de gestion interne : les versements (salaire, dividendes) se décident avec le comptable."
        actions={<Button onClick={() => setMoving(true)}><Plus /> Nouveau mouvement</Button>}
      />
      <div className="mb-5">{picker}</div>
      <ErrorText>{error}</ErrorText>
      {data && (
        <>
          <div className="mb-4 grid gap-3 md:grid-cols-2">
            {data.partners.map((p) => <PartnerRing key={p.user_id} partner={p} />)}
          </div>
          <Card className="gap-0 overflow-hidden p-0">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{period.label}</th>
                  {data.partners.map((p) => <th key={p.user_id} className="w-36 px-4 py-2.5 text-right font-medium">{p.name}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <PartnerRow key={r.key} open={open === r.key} onToggle={() => toggle(r.key)} label={`${r.sign} ${r.label}`} hint={r.hint} values={data.partners.map((p) => p[r.field] as number)}>
                    {detail(r.key)}
                  </PartnerRow>
                ))}
                <tr className="bg-muted/40 font-semibold">
                  <td className="px-4 py-3">= Solde de la période</td>
                  {data.partners.map((p) => <td key={p.user_id} className={cn('px-4 py-3 text-right tabular-nums', p.balance_cents < 0 && 'text-destructive')}>{formatMoney(p.balance_cents)}</td>)}
                </tr>
              </tbody>
            </table>
          </Card>

          <Card className="mt-4 gap-2 p-4 text-sm">
            <div className="font-medium">Agence · {period.label}</div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
              <Kpi label="Encaissé (HT)" cents={data.agency.revenue_cents} />
              <Kpi label="Pigistes" cents={-data.agency.freelance_cents} />
              <Kpi label="Dépenses" cents={-data.agency.expenses_cents} />
              <Kpi label="Résultat" cents={data.agency.revenue_cents - data.agency.freelance_cents - data.agency.expenses_cents} strong />
            </div>
            <p className="text-xs text-muted-foreground">Revenus comptés à l’encaissement. Taxes exclues : elles appartiennent aux gouvernements.</p>
          </Card>
        </>
      )}
      <MovementSheet open={moving} onOpenChange={setMoving} partners={data?.partners ?? []} onSaved={reload} />
    </>
  )
}

/* ---------- Anneau : ce qui reste vs ce qui part ---------- */

const RING = { size: 132, stroke: 6, gap: 5 }

function PartnerRing({ partner: p }: { partner: Partner }) {
  const base = p.revenue_cents + p.contributions_cents
  const kept = Math.max(0, p.balance_cents)
  const parts = [
    { key: 'kept', label: 'Reste', cents: kept, color: 'var(--color-foreground, currentColor)', strong: true },
    { key: 'expenses', label: 'Dépenses', cents: p.expenses_cents, color: '#888780' },
    { key: 'freelance', label: 'Pigistes', cents: p.freelance_cents, color: '#B4B2A9' },
    { key: 'withdrawals', label: 'Retraits', cents: p.withdrawals_cents, color: '#D3D1C7' },
  ]
  const spent = p.expenses_cents + p.freelance_cents + p.withdrawals_cents
  const total = Math.max(base, kept + spent, 1)
  const r = (RING.size - RING.stroke) / 2
  const circ = 2 * Math.PI * r
  const visible = parts.filter((x) => x.cents > 0)
  // Bouts arrondis : chaque segment est raccourci de l'épaisseur du trait + un petit espace.
  const trim = visible.length > 1 ? RING.stroke + RING.gap : 0
  let offset = 0
  const segs = visible.map((x) => {
    const len = (x.cents / total) * circ
    const seg = { ...x, dash: Math.max(0.01, len - trim), start: offset + trim / 2 }
    offset += len
    return seg
  })
  const pct = base > 0 ? Math.round((p.balance_cents / base) * 100) : 0
  const negative = p.balance_cents < 0

  return (
    <Card className="gap-3 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{p.name}</span>
        <span className="text-xs text-muted-foreground">sur {formatMoney(p.revenue_cents)} encaissés</span>
      </div>
      <div className="flex items-center gap-5">
        <svg width={RING.size} height={RING.size} viewBox={`0 0 ${RING.size} ${RING.size}`} role="img" className="shrink-0 text-foreground"
          aria-label={`${p.name} : ${pct} % reste`}>
          <circle cx={RING.size / 2} cy={RING.size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.06} strokeWidth={RING.stroke} />
          <g transform={`rotate(-90 ${RING.size / 2} ${RING.size / 2})`} fill="none" strokeWidth={RING.stroke} strokeLinecap="round">
            {segs.map((sg) => (
              <circle key={sg.key} cx={RING.size / 2} cy={RING.size / 2} r={r} stroke={sg.strong ? 'currentColor' : sg.color}
                strokeDasharray={`${sg.dash} ${circ}`} strokeDashoffset={-sg.start} />
            ))}
          </g>
          <text x="50%" y="49%" textAnchor="middle" className={cn('fill-current text-2xl font-semibold tabular-nums', negative && 'fill-destructive')}>
            {base > 0 ? `${pct} %` : '—'}
          </text>
          <text x="50%" y="63%" textAnchor="middle" className="fill-muted-foreground text-xs">reste</text>
        </svg>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm">
          {parts.map((x) => (
            <div key={x.key} className={cn('flex items-center justify-between gap-2', !x.strong && 'text-muted-foreground', x.cents === 0 && !x.strong && 'opacity-60')}>
              <span className="flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ background: x.strong ? 'currentColor' : x.color }} />
                {x.label}
              </span>
              <span className={cn('tabular-nums', x.strong && 'font-medium', x.strong && negative && 'text-destructive')}>
                {formatMoney(x.strong ? p.balance_cents : x.cents)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}

function Kpi({ label, cents, strong }: { label: string; cents: number; strong?: boolean }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn('tabular-nums', strong && 'font-semibold', cents < 0 && !strong && 'text-muted-foreground')}>{formatMoney(cents)}</div>
    </div>
  )
}

function PartnerRow({ open, onToggle, label, hint, values, children }: { open: boolean; onToggle: () => void; label: string; hint: string; values: number[]; children: ReactNode }) {
  const empty = Array.isArray(children) ? children.length === 0 : !children
  return (
    <>
      <tr onClick={empty ? undefined : onToggle} className={cn(!empty && 'cursor-pointer hover:bg-muted/40')}>
        <td className="px-4 py-3">
          <div className="flex items-center gap-1.5">
            {!empty && (open ? <ChevronDown className="size-4 text-muted-foreground" /> : <ChevronRight className="size-4 text-muted-foreground" />)}
            <span>{label}</span>
          </div>
          <div className="text-xs text-muted-foreground">{hint}</div>
        </td>
        {values.map((v, i) => <td key={i} className="px-4 py-3 text-right tabular-nums">{formatMoney(v)}</td>)}
      </tr>
      {open && !empty && (
        <tr>
          <td colSpan={values.length + 1} className="bg-muted/20 px-4 py-2">
            <div className="flex flex-col divide-y">{children}</div>
          </td>
        </tr>
      )}
    </>
  )
}

function DetailRow({ date, label, sub, j, m, action }: { date: string; label: ReactNode; sub: string; j: number; m: number; action?: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)_9rem_9rem_1rem] items-center gap-2 py-1.5 text-xs">
      <span className="text-muted-foreground tabular-nums">{formatDate(date, 'short')}</span>
      <span className="min-w-0 truncate"><span className="font-medium">{label}</span>{sub && <span className="text-muted-foreground"> · {sub}</span>}</span>
      <span className="text-right tabular-nums">{j ? formatMoney(j) : '—'}</span>
      <span className="text-right tabular-nums">{m ? formatMoney(m) : '—'}</span>
      <span>{action}</span>
    </div>
  )
}

function MovementSheet({ open, onOpenChange, partners, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; partners: Partner[]; onSaved: () => void }) {
  const [f, setF] = useState({ date: new Date().toISOString().slice(0, 10), user_id: '', type: 'retrait', nature: 'salaire', amount: '', note: '' })
  const [error, setError] = useState<string | null>(null)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      await api('/finances/movements', { method: 'POST', body: { ...f, user_id: Number(f.user_id || partners[0]?.user_id), amount_cents: toCents(f.amount) } })
      onOpenChange(false)
      setF((s) => ({ ...s, amount: '', note: '' }))
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const natures = f.type === 'retrait' ? ['salaire', 'dividende', 'avance', 'autre'] : ['remboursement_avance', 'autre']
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Nouveau mouvement"
      description="Argent versé par la compagnie à un associé (retrait) ou mis dans la compagnie (apport). Les remboursements de notes de frais s’ajoutent tout seuls."
      footer={
        <>
          <Button type="submit" form="movement-form">Enregistrer</Button>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Annuler</Button>
        </>
      }
    >
      <form id="movement-form" onSubmit={save} className="flex flex-col gap-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Associé">
            <NativeSelect value={f.user_id || String(partners[0]?.user_id ?? '')} onChange={(e) => setF({ ...f, user_id: e.target.value })}>
              {partners.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Date"><Input type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Sens">
            <NativeSelect value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, nature: e.target.value === 'retrait' ? 'salaire' : 'remboursement_avance' })}>
              <option value="retrait">Retrait (la compagnie verse)</option>
              <option value="apport">Apport (l’associé met)</option>
            </NativeSelect>
          </Field>
          <Field label="Nature">
            <NativeSelect value={f.nature} onChange={(e) => setF({ ...f, nature: e.target.value })}>
              {natures.map((n) => <option key={n} value={n}>{natureLabel[n]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Montant *"><Input inputMode="decimal" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="0,00" /></Field>
        </div>
        <Field label="Note"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {f.nature === 'avance' && <p className="text-xs text-amber-700">Les avances à un actionnaire ont des règles fiscales strictes de remboursement : à valider avec le comptable.</p>}
        <ErrorText>{error}</ErrorText>
      </form>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Rapports                                                            */
/* ------------------------------------------------------------------ */

type TaxRow = { id: number; number: string | null; date: string; label: string; subtotal_cents: number; gst_cents: number; qst_cents: number; file_url?: string | null; report_number?: string | null; type?: string }
type Taxes = {
  collected: { gst_cents: number; qst_cents: number; rows: TaxRow[] }
  paid: { gst_cents: number; qst_cents: number; rows: TaxRow[] }
  net: { gst_cents: number; qst_cents: number }
  filing: { id: number; filed_on: string | null; note: string | null } | null
}
type ExpRow = { id: number; type: string; date: string; label: string; description: string | null; number: string | null; category: string; subtotal_cents: number; gst_cents: number; qst_cents: number; tip_cents: number; total_cents: number; julien_pct: number; is_capital: number; paid_by: string; file_url: string | null }
type Revenue = { invoiced: { id: number; number: string; date: string; title: string | null; client: string; subtotal_cents: number; total_cents: number; status: string }[]; collected: Encaissement[] }
type T4aRow = { id: number; name: string; kind: string; postal_address: string | null; business_number: string | null; gst_number: string | null; qst_number: string | null; fees_cents: number; invoices: number }

export function ReportsPage() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('rapport') ?? 'taxes'
  const { data: settings } = useApi<Record<string, string | null>>('/settings')
  const quarter = `T${Math.floor(new Date().getMonth() / 3) + 1}`
  const freq = settings?.tax_filing_frequency
  const { period, year, picker } = usePeriod(tab === 'taxes' && freq === 'trimestrielle' ? quarter : tab === 'taxes' && freq === 'mensuelle' ? `M${new Date().getMonth() + 1}` : 'annee')

  return (
    <>
      <PageHeader title="Rapports" description="Pour les déclarations et le comptable. Chaque rapport s’exporte en CSV (Excel, Numbers)." />
      <Tabs value={tab} onValueChange={(v) => { const n = new URLSearchParams(params); n.set('rapport', String(v)); n.delete('periode'); setParams(n, { replace: true }) }}>
        <TabsList className="mb-5">
          <TabsTab value="taxes">TPS / TVQ</TabsTab>
          <TabsTab value="depenses">Dépenses</TabsTab>
          <TabsTab value="revenus">Revenus</TabsTab>
          <TabsTab value="t4a">T4A</TabsTab>
        </TabsList>
      </Tabs>
      {tab !== 't4a' && <div className="mb-5">{picker}</div>}
      {tab === 'taxes' && <TaxReport period={period} />}
      {tab === 'depenses' && <ExpenseReport period={period} />}
      {tab === 'revenus' && <RevenueReport period={period} />}
      {tab === 't4a' && <T4aReport year={year} />}
    </>
  )
}

function TaxReport({ period }: { period: Period }) {
  const { data, reload } = useApi<Taxes>(`/finances/reports/taxes?from=${period.from}&to=${period.to}`)
  const [busy, setBusy] = useState(false)
  if (!data) return null
  const ended = period.to < new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
  const markFiled = async () => {
    setBusy(true)
    try { await api('/finances/tax-filings', { method: 'POST', body: { from: period.from, to: period.to } }); reload() } finally { setBusy(false) }
  }
  const unmark = async () => {
    if (!data.filing) return
    setBusy(true)
    try { await api(`/finances/tax-filings/${data.filing.id}`, { method: 'DELETE' }); reload() } finally { setBusy(false) }
  }
  const exportCsv = () =>
    downloadCsv(`TPS-TVQ_${period.from}_${period.to}.csv`, ['Sens', 'Date', 'Pièce', 'Nom', 'Avant taxes', 'TPS', 'TVQ', 'Reçu'], [
      ...data.collected.rows.map((r) => ['Perçue', r.date, r.number, r.label, amt(r.subtotal_cents), amt(r.gst_cents), amt(r.qst_cents), '']),
      ...data.paid.rows.map((r) => ['Payée', r.date, r.number ?? r.report_number, r.label, amt(r.subtotal_cents), amt(r.gst_cents), amt(r.qst_cents), r.file_url ?? 'manquant']),
      [],
      ['Net à remettre', '', '', '', '', amt(data.net.gst_cents), amt(data.net.qst_cents), ''],
    ])
  const missing = data.paid.rows.filter((r) => !r.file_url).length
  return (
    <div className="flex flex-col gap-5">
      <Card className="gap-0 overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <tr><th className="px-4 py-2.5 font-medium">{period.label}</th><th className="px-4 py-2.5 text-right font-medium">TPS</th><th className="px-4 py-2.5 text-right font-medium">TVQ</th></tr>
          </thead>
          <tbody className="divide-y">
            <tr><td className="px-4 py-3">Perçues sur les factures <span className="text-muted-foreground">({data.collected.rows.length})</span></td><td className="px-4 py-3 text-right tabular-nums">{formatMoney(data.collected.gst_cents)}</td><td className="px-4 py-3 text-right tabular-nums">{formatMoney(data.collected.qst_cents)}</td></tr>
            <tr><td className="px-4 py-3">− Payées sur les dépenses, pigistes et notes de frais <span className="text-muted-foreground">({data.paid.rows.length})</span></td><td className="px-4 py-3 text-right tabular-nums">{formatMoney(data.paid.gst_cents)}</td><td className="px-4 py-3 text-right tabular-nums">{formatMoney(data.paid.qst_cents)}</td></tr>
            <tr className="bg-muted/40 font-semibold">
              <td className="px-4 py-3">{data.net.gst_cents + data.net.qst_cents >= 0 ? '= Net à remettre' : '= Remboursement à recevoir'}</td>
              <td className="px-4 py-3 text-right tabular-nums">{formatMoney(data.net.gst_cents)}</td>
              <td className="px-4 py-3 text-right tabular-nums">{formatMoney(data.net.qst_cents)}</td>
            </tr>
          </tbody>
        </table>
      </Card>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {data.filing ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-medium"><Check className="size-4 text-emerald-600" /> {data.filing.filed_on ? `Déclarée le ${formatDate(data.filing.filed_on)}` : (data.filing.note ?? 'Déclarée')}</span>
            <Button variant="ghost" size="sm" disabled={busy} onClick={unmark}>Annuler</Button>
          </>
        ) : ended ? (
          <Button variant="outline" disabled={busy} onClick={markFiled}><Check /> Marquer comme déclarée</Button>
        ) : (
          <span className="text-muted-foreground">Période en cours : à déclarer une fois terminée.</span>
        )}
      </div>
      {missing > 0 && <p className="text-sm text-amber-700">{missing} pièce{missing > 1 ? 's' : ''} sans reçu joint : sans reçu, les taxes payées peuvent être refusées.</p>}
      <div><Button variant="outline" onClick={exportCsv}><Download /> Exporter en CSV (détail par pièce)</Button></div>
      <p className="text-xs text-muted-foreground">Taxes perçues à la date de la facture, taxes payées à la date de la dépense. À valider avec le comptable avant de déclarer.</p>
    </div>
  )
}

function ExpenseReport({ period }: { period: Period }) {
  const { data } = useApi<{ rows: ExpRow[] }>(`/finances/reports/expenses?from=${period.from}&to=${period.to}`)
  const byCat = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of data?.rows ?? []) m.set(r.category, (m.get(r.category) ?? 0) + r.subtotal_cents + r.tip_cents)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [data])
  if (!data) return null
  if (!data.rows.length) return <EmptyState>Aucune dépense sur cette période.</EmptyState>
  const total = byCat.reduce((s, [, v]) => s + v, 0)
  const capital = data.rows.filter((r) => r.is_capital)
  const exportCsv = () =>
    downloadCsv(`Depenses_${period.from}_${period.to}.csv`, ['Date', 'Fournisseur', 'Description', 'N° facture', 'Catégorie', 'Payé par', 'Avant taxes', 'TPS', 'TVQ', 'Pourboire', 'Total', 'Imputé Julien %', 'Immobilisation', 'Reçu'], data.rows.map((r) => [
      r.date, r.label, r.description, r.number, r.category, r.paid_by, amt(r.subtotal_cents), amt(r.gst_cents), amt(r.qst_cents), amt(r.tip_cents), amt(r.total_cents), Math.round(r.julien_pct), r.is_capital ? 'oui' : 'non', r.file_url ?? '',
    ]))
  return (
    <div className="flex flex-col gap-5">
      <Card className="gap-0 overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <tr><th className="px-4 py-2.5 font-medium">Catégorie · {period.label}</th><th className="px-4 py-2.5 text-right font-medium">Avant taxes</th><th className="hidden w-40 px-4 py-2.5 sm:table-cell" /></tr>
          </thead>
          <tbody className="divide-y">
            {byCat.map(([cat, v]) => (
              <tr key={cat}>
                <td className="px-4 py-2.5">{cat}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(v)}</td>
                <td className="hidden px-4 py-2.5 sm:table-cell"><div className="h-2 rounded-full bg-foreground/70" style={{ width: `${Math.max(2, (v / byCat[0][1]) * 100)}%` }} /></td>
              </tr>
            ))}
            <tr className="bg-muted/40 font-semibold"><td className="px-4 py-3">Total</td><td className="px-4 py-3 text-right tabular-nums">{formatMoney(total)}</td><td className="hidden sm:table-cell" /></tr>
          </tbody>
        </table>
      </Card>
      {capital.length > 0 && (
        <Card className="gap-2 p-4 text-sm">
          <div className="font-medium">Immobilisations (à amortir, pour le comptable)</div>
          {capital.map((r) => (
            <div key={r.id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate"><span className="text-muted-foreground tabular-nums">{r.date}</span> · {r.label} — {r.description}</span>
              <span className="tabular-nums">{formatMoney(r.subtotal_cents)}</span>
            </div>
          ))}
        </Card>
      )}
      <div><Button variant="outline" onClick={exportCsv}><Download /> Exporter en CSV (toutes les dépenses)</Button></div>
    </div>
  )
}

function RevenueReport({ period }: { period: Period }) {
  const { data } = useApi<Revenue>(`/finances/reports/revenue?from=${period.from}&to=${period.to}`)
  if (!data) return null
  const months = new Map<string, { invoiced: number; collected: number }>()
  for (const d of data.invoiced) {
    const k = d.date.slice(0, 7)
    months.set(k, { invoiced: (months.get(k)?.invoiced ?? 0) + d.subtotal_cents, collected: months.get(k)?.collected ?? 0 })
  }
  for (const p of data.collected) {
    const k = p.paid_on.slice(0, 7)
    months.set(k, { invoiced: months.get(k)?.invoiced ?? 0, collected: (months.get(k)?.collected ?? 0) + p.ht_cents })
  }
  const clients = new Map<string, number>()
  for (const d of data.invoiced) clients.set(d.client, (clients.get(d.client) ?? 0) + d.subtotal_cents)
  const sorted = [...months.entries()].sort()
  const max = Math.max(1, ...sorted.flatMap(([, v]) => [v.invoiced, v.collected]))
  const jTotal = data.collected.reduce((s, p) => s + p.julien_cents, 0)
  const mTotal = data.collected.reduce((s, p) => s + p.manon_cents, 0)
  const exportCsv = () =>
    downloadCsv(`Revenus_${period.from}_${period.to}.csv`, ['Type', 'Date', 'Facture', 'Client', 'Titre', 'Montant HT', 'Julien', 'Manon'], [
      ...data.invoiced.map((d) => ['Facturé', d.date, d.number, d.client, d.title, amt(d.subtotal_cents), '', '']),
      ...data.collected.map((p) => ['Encaissé', p.paid_on, p.number, p.client, p.title, amt(p.ht_cents), amt(p.julien_cents), amt(p.manon_cents)]),
    ])
  if (!sorted.length) return <EmptyState>Aucune facture ni paiement sur cette période.</EmptyState>
  return (
    <div className="flex flex-col gap-5">
      <Card className="gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium">Par mois, hors taxes</span>
          <span className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-foreground/25" /> Facturé</span>
            <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-foreground" /> Encaissé</span>
          </span>
        </div>
        <div className="flex flex-col gap-2">
          {sorted.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[5.5rem_minmax(0,1fr)_7rem] items-center gap-3 text-xs">
              <span className="text-muted-foreground">{MONTHS[Number(k.slice(5)) - 1]} {k.slice(0, 4)}</span>
              <div className="flex flex-col gap-1">
                <div className="h-2 rounded-full bg-foreground/25" style={{ width: `${(v.invoiced / max) * 100}%` }} />
                <div className="h-2 rounded-full bg-foreground" style={{ width: `${(v.collected / max) * 100}%` }} />
              </div>
              <span className="text-right tabular-nums">{formatMoney(v.collected)}</span>
            </div>
          ))}
        </div>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="gap-2 p-4 text-sm">
          <div className="font-medium">Facturé par client</div>
          {[...clients.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => (
            <div key={c} className="flex justify-between"><span>{c}</span><span className="tabular-nums">{formatMoney(v)}</span></div>
          ))}
        </Card>
        <Card className="gap-2 p-4 text-sm">
          <div className="font-medium">Encaissé par associé</div>
          <div className="flex justify-between"><span>Julien</span><span className="tabular-nums">{formatMoney(jTotal)}</span></div>
          <div className="flex justify-between"><span>Manon</span><span className="tabular-nums">{formatMoney(mTotal)}</span></div>
          <p className="text-xs text-muted-foreground">Avant pigistes et dépenses : voir Comptes associés.</p>
        </Card>
      </div>
      <div><Button variant="outline" onClick={exportCsv}><Download /> Exporter en CSV</Button></div>
    </div>
  )
}

function T4aReport({ year }: { year: number }) {
  const [, setParams] = useSearchParams()
  const { data } = useApi<{ rows: T4aRow[] }>(`/finances/reports/t4a?year=${year}`)
  if (!data) return null
  const exportCsv = () =>
    downloadCsv(`T4A_${year}.csv`, ['Nom', 'Type', 'Adresse', 'NE', 'TPS', 'TVQ', 'Honoraires payés HT (case 048)', 'Factures', 'Feuillet requis (> 500 $)'], data.rows.map((r) => [
      r.name, r.kind, r.postal_address?.replace(/\n/g, ', '), r.business_number, r.gst_number, r.qst_number, amt(r.fees_cents), r.invoices, r.fees_cents > 50000 ? 'oui' : 'non',
    ]))
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <NativeSelect aria-label="Année" value={year} onChange={(e) => setParams({ rapport: 't4a', annee: e.target.value }, { replace: true })} className="w-28">
          {[new Date().getFullYear(), new Date().getFullYear() - 1, new Date().getFullYear() - 2].map((y) => <option key={y} value={y}>{y}</option>)}
        </NativeSelect>
        <span className="text-sm text-muted-foreground">Année civile · honoraires payés, hors TPS/TVQ</span>
      </div>
      {data.rows.length === 0 ? (
        <EmptyState>Aucun pigiste payé en {year}.</EmptyState>
      ) : (
        <Card className="gap-0 overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="px-4 py-2.5 font-medium">Pigiste</th><th className="hidden px-4 py-2.5 font-medium md:table-cell">Adresse · NE</th><th className="px-4 py-2.5 text-right font-medium">Honoraires (case 048)</th><th className="px-4 py-2.5 font-medium">T4A</th></tr>
            </thead>
            <tbody className="divide-y">
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3"><Link to={`/pigistes/${r.id}`} className="font-medium underline">{r.name}</Link><div className="text-xs text-muted-foreground">{r.invoices} facture{r.invoices > 1 ? 's' : ''} payée{r.invoices > 1 ? 's' : ''}</div></td>
                  <td className="hidden px-4 py-3 text-xs md:table-cell">
                    <div className="whitespace-pre-line">{r.postal_address ?? <span className="text-amber-700">Adresse manquante</span>}</div>
                    <div className="text-muted-foreground">{r.business_number ? `NE ${r.business_number}` : 'NE non renseigné'}</div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(r.fees_cents)}</td>
                  <td className="px-4 py-3">{r.fees_cents > 50000 ? <Badge variant="warning">Requis</Badge> : <Badge variant="muted">Non requis</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <div><Button variant="outline" onClick={exportCsv}><Download /> Exporter en CSV</Button></div>
      <p className="text-xs text-muted-foreground">
        Un T4A est généralement exigé au-delà de 500 $ d’honoraires dans l’année, à produire avant la fin février de l’année suivante. Le NAS s’ajoute hors du portail.
        Le studio doit avoir un compte de retenues (RP) auprès de l’ARC. À confirmer avec le comptable, ainsi que le relevé 1 au Québec.
      </p>
    </div>
  )
}
