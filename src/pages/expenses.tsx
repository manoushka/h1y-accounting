import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Car, ChevronDown, ChevronRight, ExternalLink, FolderOpen, Paperclip, Plus, Receipt, Repeat, UserRound, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, NativeSelect } from '@/components/ui/input'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { Sheet } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs'
import { EmptyState, ErrorText, Field, PageHeader, SearchBox, useDebounced } from '@/components/page'
import { api, useApi } from '@/lib/api'
import { attributionLabel, attributionOptions, formatDate, GST_RATE, QST_RATE } from '@/lib/documents'
import { fromCents, toCents } from '@/lib/money'
import { pickFolder, uploadExpenseFile, type DriveStatus } from '@/lib/drive'
import { cn, formatMoney } from '@/lib/utils'
import type { Project } from '@/pages/projects'
import type { Collaborator } from '@/pages/collaborators'

export type ExpenseType = 'depense' | 'kilometrage' | 'pigiste'

export type Expense = {
  id: number
  type: ExpenseType
  date: string
  vendor: string | null
  collaborator_id: number | null
  collaborator_name: string | null
  vendor_invoice_no: string | null
  description: string | null
  category_id: number | null
  category_name: string | null
  subtotal_cents: number
  gst_cents: number
  qst_cents: number
  tip_cents: number
  total_cents: number
  km: number | null
  km_rate_cents: number | null
  trip: string | null
  project_id: number | null
  project_name: string | null
  client_company: string | null
  line_id: number | null
  line_description: string | null
  line_document_number: string | null
  line_document_status: string | null
  julien_pct: number
  status: 'a_payer' | 'payee'
  due_date: string | null
  paid_on: string | null
  is_capital: number
  rebillable: number
  recurrence: 'mensuelle' | 'annuelle' | null
  recurrence_freq: 'mensuelle' | 'annuelle' | null
  recurrence_on: number | null
  recurring_from: number | null
  subscription_id: number | null
  file_name: string | null
  file_url: string | null
  currency: 'CAD' | 'USD'
  fx_subtotal_cents: number | null
  fx_gst_cents: number | null
  fx_qst_cents: number | null
  fx_tip_cents: number | null
  fx_rate: number | null
  fx_source: 'banque_du_canada' | 'releve' | null
}

export type Category = { id: number; name: string; position: number; hidden: number; used: number }

type Subscription = {
  id: number
  vendor: string | null
  description: string | null
  recurrence: 'mensuelle' | 'annuelle'
  recurrence_active: number
  category_name: string | null
  last_total_cents: number
  last_date: string
  occurrences: number
  receipts: number
}

const typeLabel: Record<ExpenseType, string> = { depense: 'Dépense', kilometrage: 'Kilométrage', pigiste: 'Facture de pigiste' }
const freqLabel = { mensuelle: 'Mensuel', annuelle: 'Annuel' } as const
const today = () => new Date().toISOString().slice(0, 10)

/** Le client a-t-il payé la facture liée ? */
function clientPaidBadge(e: Pick<Expense, 'line_document_number' | 'line_document_status'>) {
  if (!e.line_document_number) return null
  const paid = e.line_document_status === 'payee'
  return (
    <span className={cn('text-xs', paid ? 'text-emerald-700' : 'text-amber-700')}>
      {paid ? 'Client a payé' : 'Client pas encore payé'} ({e.line_document_number})
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function ExpensesPage() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('onglet') ?? 'tout'
  const year = params.get('annee') ?? String(new Date().getFullYear())
  const [category, setCategory] = useState('')
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const [sheet, setSheet] = useState<{ type: ExpenseType; expense?: Expense } | null>(null)
  const [subId, setSubId] = useState<number | null>(null)

  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params)
    if (v === null) next.delete(k)
    else next.set(k, v)
    setParams(next, { replace: true })
  }

  // Ouverture directe depuis le menu « + Nouveau » (?nouveau=depense|pigiste|kilometrage).
  useEffect(() => {
    const n = params.get('nouveau') as ExpenseType | null
    if (n && n in typeLabel) {
      setSheet({ type: n })
      setParam('nouveau', null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const { data: years } = useApi<string[]>('/expenses/years')
  const { data: categories } = useApi<Category[]>('/expense-categories')
  const typeFilter = tab === 'depenses' ? 'depense' : tab === 'pigistes' ? 'pigiste' : ''
  const query = new URLSearchParams({ year, type: typeFilter, category_id: category, q: dq }).toString()
  const { data, error, loading, reload } = useApi<Expense[]>(tab === 'abonnements' ? null : `/expenses?${query}`)
  const { data: subs, reload: reloadSubs } = useApi<Subscription[]>(tab === 'abonnements' ? '/expenses/subscriptions' : null)

  const sums = useMemo(() => {
    const rows = data ?? []
    return {
      subtotal: rows.reduce((s, e) => s + e.subtotal_cents, 0),
      gst: rows.reduce((s, e) => s + e.gst_cents, 0),
      qst: rows.reduce((s, e) => s + e.qst_cents, 0),
      due: rows.filter((e) => e.status === 'a_payer').reduce((s, e) => s + e.total_cents, 0),
    }
  }, [data])

  const afterSave = () => {
    reload()
    reloadSubs()
  }

  return (
    <>
      <PageHeader
        title="Dépenses"
        description="Les dépenses de la compagnie et les factures des pigistes. Les dépenses payées de votre poche vont dans les notes de frais."
        actions={
          <Menu>
            <MenuTrigger render={<Button />}>
              <Plus /> Nouvelle <ChevronDown />
            </MenuTrigger>
            <MenuContent align="end" className="w-56">
              <MenuItem onClick={() => setSheet({ type: 'depense' })}><Receipt /> Dépense</MenuItem>
              <MenuItem onClick={() => setSheet({ type: 'pigiste' })}><UserRound /> Facture de pigiste</MenuItem>
              <MenuItem onClick={() => setSheet({ type: 'kilometrage' })}><Car /> Kilométrage</MenuItem>
            </MenuContent>
          </Menu>
        }
      />

      <Tabs value={tab} onValueChange={(v) => setParam('onglet', v === 'tout' ? null : String(v))}>
        <TabsList className="mb-5">
          <TabsTab value="tout">Tout</TabsTab>
          <TabsTab value="depenses">Dépenses</TabsTab>
          <TabsTab value="pigistes">Pigistes</TabsTab>
          <TabsTab value="abonnements">Abonnements</TabsTab>
        </TabsList>
      </Tabs>

      {tab === 'abonnements' ? (
        <Subscriptions
          rows={subs}
          onChanged={() => reloadSubs()}
          onEdit={(id) => setSubId(id)}
          onToggle={async (s) => {
            await api(`/expenses/${s.id}/recurrence`, { method: 'POST', body: { active: !s.recurrence_active } })
            reloadSubs()
          }}
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <NativeSelect aria-label="Année" value={year} onChange={(e) => setParam('annee', e.target.value)} className="w-28">
              {(years ?? [year]).map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </NativeSelect>
            {tab !== 'pigistes' && (
              <NativeSelect aria-label="Catégorie" value={category} onChange={(e) => setCategory(e.target.value)} className="w-56">
                <option value="">Toutes les catégories</option>
                {categories?.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </NativeSelect>
            )}
            <div className="min-w-48 flex-1">
              <SearchBox value={q} onChange={setQ} placeholder="Rechercher…" />
            </div>
          </div>

          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={`Total ${year}, avant taxes`} value={sums.subtotal} />
            <Stat label="TPS payée" value={sums.gst} />
            <Stat label="TVQ payée" value={sums.qst} />
            <Stat label="Pigistes à payer" value={sums.due} tone={sums.due > 0 ? 'warning' : undefined} />
          </div>

          <ErrorText>{error}</ErrorText>
          {data && data.length === 0 && !loading && <EmptyState>Aucune dépense pour ces filtres.</EmptyState>}
          {data && data.length > 0 && (
            <div className="overflow-hidden rounded-xl border">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                    <th className="px-4 py-2.5 font-medium">Fournisseur</th>
                    <th className="hidden px-4 py-2.5 font-medium md:table-cell">Catégorie / projet</th>
                    <th className="px-4 py-2.5 text-right font-medium">Total</th>
                    <th className="hidden px-4 py-2.5 font-medium sm:table-cell" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.map((e) => (
                    <tr key={e.id} onClick={() => setSheet({ type: e.type, expense: e })} className="cursor-pointer hover:bg-muted/40">
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground tabular-nums">{formatDate(e.date, 'short')}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 font-medium">
                          {e.type === 'pigiste' ? e.collaborator_name : e.type === 'kilometrage' ? 'Kilométrage' : e.vendor}
                          {e.subscription_id && <Repeat className="size-3.5 text-muted-foreground" aria-label="Abonnement" />}
                          {e.currency === 'USD' && <span className="rounded border px-1 text-[10px] font-normal text-muted-foreground">USD</span>}
                          {e.file_url && <Paperclip className="size-3.5 text-muted-foreground" aria-label="Pièce jointe" />}
                        </div>
                        <div className="text-muted-foreground">
                          {e.type === 'kilometrage' ? `${e.trip ?? ''} · ${String(e.km).replace('.', ',')} km` : e.description}
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <div>{e.type === 'pigiste' ? 'Pigiste' : e.category_name ?? '—'}</div>
                        {e.project_name && <div className="text-muted-foreground">{e.client_company} · {e.project_name}</div>}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{formatMoney(e.total_cents)}</td>
                      <td className="hidden px-4 py-3 sm:table-cell">
                        {e.type === 'pigiste' &&
                          (e.status === 'a_payer' ? <Badge variant="warning">À payer</Badge> : <Badge variant="success">Payée</Badge>)}
                        {!!e.is_capital && <Badge variant="muted">Immobilisation</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <SubscriptionSheet id={sheet ? null : subId} onClose={() => setSubId(null)} onEdit={(e) => setSheet({ type: 'depense', expense: e })} onChanged={() => reloadSubs()} />
      <ExpenseSheet
        open={!!sheet}
        onOpenChange={(o) => !o && setSheet(null)}
        type={sheet?.type ?? 'depense'}
        expense={sheet?.expense}
        onSaved={afterSave}
      />
    </>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'warning' }) {
  return (
    <Card className="gap-1 p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn('text-lg font-semibold tabular-nums', tone === 'warning' && 'text-amber-700')}>{formatMoney(value)}</div>
    </Card>
  )
}

/* ---------- Plusieurs reçus d'un coup (abonnements) ---------- */

const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

/** Date (AAAA-MM-JJ) lue dans un nom de fichier : 2026-01-19, January 19, 2026, 19 janvier 2026, 19/01/2026. */
export function dateFromFilename(name: string): string | null {
  const n = name.toLowerCase().normalize('NFC')
  const pad = (x: number) => String(x).padStart(2, '0')
  let m = n.match(/(20\d{2})[-_.](\d{1,2})[-_.](\d{1,2})/)
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  for (const list of [MONTHS_EN, MONTHS_FR]) {
    for (let i = 0; i < 12; i++) {
      const mon = list[i]
      m = n.match(new RegExp(`${mon}\\.?\\s+(\\d{1,2}),?\\s+(20\\d{2})`))
      if (m) return `${m[2]}-${pad(i + 1)}-${pad(+m[1])}`
      m = n.match(new RegExp(`(\\d{1,2})(?:er)?\\s+${mon}\\s+(20\\d{2})`))
      if (m) return `${m[2]}-${pad(i + 1)}-${pad(+m[1])}`
    }
  }
  m = n.match(/(\d{1,2})[/-](\d{1,2})[/-](20\d{2})/)
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`
  return null
}

function BulkAttach({ subscriptionId, onDone }: { subscriptionId: number; onDone: (msg: string, ok: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const run = async (list: FileList | null) => {
    // Copie immédiate : la FileList se vide dès qu'on réinitialise le champ.
    const files = Array.from(list ?? [])
    if (!files.length) return
    setBusy(true)
    let occ: Expense[]
    try {
      occ = await api<Expense[]>(`/expenses?subscription_id=${subscriptionId}`)
    } catch (err) {
      setBusy(false)
      onDone(`Impossible de lire les échéances : ${(err as Error).message}`, false)
      return
    }
    const done: string[] = []
    const skipped: string[] = []
    const failed: string[] = []
    for (const file of files) {
      // D'abord le n° de facture du fournisseur dans le nom du fichier, sinon la date.
      const byNumber = occ.find((e) => e.vendor_invoice_no && file.name.includes(e.vendor_invoice_no))
      const d = dateFromFilename(file.name)
      const match = byNumber ?? (d && occ.filter((e) => e.date.slice(0, 7) === d.slice(0, 7)).sort((a, b) => Math.abs(+a.date.slice(8) - +d.slice(8)) - Math.abs(+b.date.slice(8) - +d.slice(8)))[0])
      if (!match) {
        skipped.push(file.name)
        continue
      }
      try {
        await uploadExpenseFile(match.id, file)
        done.push(match.date)
      } catch (err) {
        failed.push(`${file.name} : ${(err as Error).message}`)
      }
    }
    setBusy(false)
    onDone(
      [
        `${done.length} reçu${done.length > 1 ? 's' : ''} joint${done.length > 1 ? 's' : ''} sur ${files.length}.`,
        skipped.length ? `Aucune échéance trouvée pour : ${skipped.join(', ')}.` : '',
        failed.length ? `Échec de l’envoi — ${failed.join(' · ')}` : '',
      ].filter(Boolean).join(' '),
      done.length > 0 && failed.length === 0 && skipped.length === 0,
    )
  }
  return (
    <label onClick={(e) => e.stopPropagation()} className={cn('inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs hover:bg-muted/40', busy && 'pointer-events-none opacity-60')}>
      <Paperclip className="size-3.5" /> {busy ? 'Envoi…' : 'Joindre des reçus'}
      <input type="file" multiple accept="application/pdf,image/*" className="sr-only" onChange={(e) => { run(e.target.files); e.target.value = '' }} />
    </label>
  )
}

type Next = { date: string; currency: 'CAD' | 'USD'; subtotal_cents: number; planned: boolean }

/** Prochaine échéance : montant prévu (avant taxes) ou mois sauté. */
function NextDue({ id, onChanged }: { id: number; onChanged: () => void }) {
  const { data: n, reload } = useApi<Next>(`/expenses/${id}/next`)
  const [amount, setAmount] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    if (n) setAmount(fromCents(n.subtotal_cents))
  }, [n])
  if (!n) return null
  const cur = n.currency === 'USD' ? ' US$' : ' $'
  const done = (m: string) => {
    setMsg(m)
    reload()
    onChanged()
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">Prochaine échéance</span>
        <span className="tabular-nums text-muted-foreground">{formatDate(n.date)}</span>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label={`Montant avant taxes (${n.currency})`} hint={n.planned ? 'Montant prévu : les échéances suivantes le reprendront.' : 'Par défaut, le montant de la dernière échéance.'}>
          <Input inputMode="decimal" className="w-36" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Button
          variant="outline"
          onClick={async () => {
            await api(`/expenses/${id}/next`, { method: 'PUT', body: { subtotal_cents: toCents(amount) } })
            done(`Montant prévu : ${amount}${cur} avant taxes (taxes recalculées dans la même proportion).`)
          }}
        >
          Enregistrer
        </Button>
        <Button
          variant="ghost"
          onClick={async () => {
            if (!confirm(`Sauter l’échéance du ${formatDate(n.date)} ? Aucune dépense ne sera créée ce mois-là.`)) return
            await api(`/expenses/${id}/skip`, { method: 'POST' })
            done(`Échéance du ${formatDate(n.date)} sautée.`)
          }}
        >
          Sauter cette échéance
        </Button>
      </div>
      {msg && <p className="text-xs text-emerald-700">{msg}</p>}
    </div>
  )
}

/** Panneau d'un abonnement : réglages + toutes ses échéances (chacune modifiable). */
function SubscriptionSheet({ id, onClose, onEdit, onChanged }: { id: number | null; onClose: () => void; onEdit: (e: Expense) => void; onChanged: () => void }) {
  const { data: occ, reload } = useApi<Expense[]>(id ? `/expenses?subscription_id=${id}` : null)
  const template = occ?.find((e) => e.id === id)
  const [freq, setFreq] = useState<'mensuelle' | 'annuelle'>('mensuelle')
  useEffect(() => {
    if (template?.recurrence) setFreq(template.recurrence)
  }, [template?.recurrence])
  if (!id) return null
  const active = !!template?.recurrence_on
  const save = async (patch: Record<string, unknown>) => {
    if (!template) return
    if ('recurrence' in patch) {
      await api(`/expenses/${template.id}`, { method: 'PATCH', body: { ...toBody(template), recurrence: patch.recurrence } })
    }
    if ('active' in patch) await api(`/expenses/${template.id}/recurrence`, { method: 'POST', body: { active: patch.active } })
    reload()
    onChanged()
  }
  const total = (occ ?? []).reduce((s, e) => s + e.total_cents, 0)
  return (
    <Sheet
      open={!!id}
      onOpenChange={(o) => !o && onClose()}
      title={`Abonnement ${template?.vendor ?? ''}`}
      description={template ? [template.category_name, template.description].filter(Boolean).join(' · ') : undefined}
    >
      {template && (
        <div className="flex flex-col gap-5 text-sm">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Fréquence">
              <NativeSelect value={freq} onChange={(e) => { const v = e.target.value as 'mensuelle' | 'annuelle'; setFreq(v); save({ recurrence: v }) }}>
                <option value="mensuelle">Chaque mois</option>
                <option value="annuelle">Chaque année</option>
              </NativeSelect>
            </Field>
            <Field label="État">
              <Button variant="outline" onClick={() => save({ active: !active })}>{active ? 'Arrêter l’abonnement' : 'Reprendre l’abonnement'}</Button>
            </Field>
          </div>
          {active && <NextDue id={template.id} onChanged={() => { reload(); onChanged() }} />}
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="font-medium">Échéances</span>
              <span className="text-muted-foreground">{occ?.length} · total {formatMoney(total)}</span>
            </div>
            <div className="flex flex-col divide-y rounded-lg border">
              {occ?.map((e) => (
                <button key={e.id} type="button" onClick={() => onEdit(e)} className="flex items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/40">
                  <span className="w-24 shrink-0 tabular-nums text-muted-foreground">{e.date}</span>
                  <span className="min-w-0 flex-1 truncate">{e.vendor_invoice_no ?? e.description ?? ''}</span>
                  {e.file_url ? <Paperclip className="size-3.5 text-muted-foreground" aria-label="Reçu joint" /> : <span className="text-xs text-amber-700">sans reçu</span>}
                  <span className="w-24 text-right tabular-nums">{formatMoney(e.total_cents)}</span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </Sheet>
  )
}

/** Corps d'API à partir d'une dépense existante (pour modifier un seul champ). */
function toBody(e: Expense) {
  return {
    type: e.type, date: e.date, vendor: e.vendor, description: e.description, category_id: e.category_id, project_id: e.project_id,
    currency: e.currency, subtotal_cents: e.subtotal_cents, gst_cents: e.gst_cents, qst_cents: e.qst_cents, tip_cents: e.tip_cents,
    fx_subtotal_cents: e.fx_subtotal_cents, fx_gst_cents: e.fx_gst_cents, fx_qst_cents: e.fx_qst_cents, fx_tip_cents: e.fx_tip_cents,
    card_total_cents: e.currency === 'USD' && e.fx_source === 'releve' ? e.total_cents : null,
    julien_pct: e.julien_pct, is_capital: e.is_capital, rebillable: e.rebillable, vendor_invoice_no: e.vendor_invoice_no,
  }
}

function Subscriptions({ rows, onToggle, onChanged, onEdit }: { rows?: Subscription[]; onToggle: (s: Subscription) => void; onChanged: () => void; onEdit: (id: number) => void }) {
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)
  if (!rows) return null
  if (rows.length === 0)
    return <EmptyState>Aucun abonnement. Active « Récurrente » sur une dépense (ex. Figma, Notion) pour qu’elle revienne toute seule.</EmptyState>
  const monthly = rows
    .filter((r) => r.recurrence_active)
    .reduce((s, r) => s + (r.recurrence === 'annuelle' ? Math.round(r.last_total_cents / 12) : r.last_total_cents), 0)
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">
        Environ <span className="font-medium text-foreground">{formatMoney(monthly)}</span> par mois en abonnements actifs (annuels ramenés au mois).
      </p>
      <div className="overflow-hidden rounded-xl border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">Fournisseur</th>
              <th className="hidden px-4 py-2.5 font-medium md:table-cell">Catégorie</th>
              <th className="px-4 py-2.5 font-medium">Fréquence</th>
              <th className="px-4 py-2.5 text-right font-medium">Dernier montant</th>
              <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Reçus</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((s) => (
              <tr key={s.id} onClick={() => onEdit(s.id)} className={cn('cursor-pointer hover:bg-muted/40', !s.recurrence_active && 'text-muted-foreground')}>
                <td className="px-4 py-3">
                  <div className="font-medium">{s.vendor}</div>
                  <div className="text-muted-foreground">Dernière le {formatDate(s.last_date, 'short')} · {s.occurrences} fois</div>
                </td>
                <td className="hidden px-4 py-3 md:table-cell">{s.category_name ?? '—'}</td>
                <td className="px-4 py-3">{freqLabel[s.recurrence]}{!s.recurrence_active && ' · arrêté'}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatMoney(s.last_total_cents)}</td>
                <td className={cn('hidden px-4 py-3 tabular-nums sm:table-cell', s.receipts < s.occurrences && 'text-amber-700')}>{s.receipts} / {s.occurrences}</td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <BulkAttach subscriptionId={s.id} onDone={(m, ok) => { setMsg({ text: `${s.vendor} : ${m}`, ok }); onChanged() }} />
                    <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); onToggle(s) }}>{s.recurrence_active ? 'Arrêter' : 'Reprendre'}</Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {msg && <p className={cn('mt-3 rounded-lg border p-3 text-sm', msg.ok ? 'text-emerald-700' : 'border-destructive/30 text-destructive')}>{msg.text}</p>}
      <p className="mt-3 text-xs text-muted-foreground">« Joindre des reçus » : choisis plusieurs PDF d’un coup. Chacun va sur la bonne échéance, d’après le n° de facture ou la date dans le nom du fichier.</p>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Panneau de saisie                                                   */
/* ------------------------------------------------------------------ */

type Form = {
  date: string
  vendor: string
  description: string
  category_id: string
  project_id: string
  subtotal: string
  gst: string
  qst: string
  tip: string
  autoTax: boolean
  km: string
  km_rate: string
  trip: string
  collaborator_id: string
  vendor_invoice_no: string
  line_id: string
  julien_pct: string
  status: 'a_payer' | 'payee'
  due_date: string
  paid_on: string
  recurrence: '' | 'mensuelle' | 'annuelle'
  is_capital: boolean
  rebillable: boolean
  currency: 'CAD' | 'USD'
  card_total: string
}

const taxes = (subtotal: string) => {
  const s = toCents(subtotal)
  return { gst: fromCents(Math.round(s * GST_RATE), true), qst: fromCents(Math.round(s * QST_RATE), true) }
}

function initialForm(type: ExpenseType, e?: Expense, preset?: Partial<Form>, kmRate?: string): Form {
  if (e)
    return {
      date: e.date,
      vendor: e.vendor ?? '',
      description: e.description ?? '',
      category_id: e.category_id ? String(e.category_id) : '',
      project_id: e.project_id ? String(e.project_id) : '',
      // En USD, les champs montrent les montants de la facture d'origine.
      subtotal: fromCents(e.currency === 'USD' ? e.fx_subtotal_cents : e.subtotal_cents, true),
      gst: fromCents(e.currency === 'USD' ? e.fx_gst_cents : e.gst_cents, true),
      qst: fromCents(e.currency === 'USD' ? e.fx_qst_cents : e.qst_cents, true),
      tip: fromCents(e.currency === 'USD' ? e.fx_tip_cents : e.tip_cents, true),
      currency: e.currency ?? 'CAD',
      card_total: e.currency === 'USD' && e.fx_source === 'releve' ? fromCents(e.total_cents) : '',
      autoTax: false,
      km: e.km ? String(e.km).replace('.', ',') : '',
      km_rate: fromCents(e.km_rate_cents ?? 0, true),
      trip: e.trip ?? '',
      collaborator_id: e.collaborator_id ? String(e.collaborator_id) : '',
      vendor_invoice_no: e.vendor_invoice_no ?? '',
      line_id: e.line_id ? String(e.line_id) : '',
      julien_pct: String(e.julien_pct),
      status: e.status,
      due_date: e.due_date ?? '',
      paid_on: e.paid_on ?? '',
      recurrence: e.recurrence ?? '',
      is_capital: !!e.is_capital,
      rebillable: !!e.rebillable,
    }
  return {
    date: today(),
    vendor: '',
    description: '',
    category_id: '',
    project_id: '',
    subtotal: '',
    gst: '',
    qst: '',
    tip: '',
    autoTax: true,
    km: '',
    km_rate: kmRate ?? '0,72',
    trip: '',
    collaborator_id: '',
    vendor_invoice_no: '',
    line_id: '',
    julien_pct: type === 'pigiste' ? '' : '50',
    status: type === 'pigiste' ? 'a_payer' : 'payee',
    due_date: '',
    paid_on: '',
    recurrence: '',
    is_capital: false,
    rebillable: false,
    currency: 'CAD',
    card_total: '',
    ...preset,
  }
}

export function ExpenseSheet({
  open,
  onOpenChange,
  type,
  expense,
  preset,
  reportId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  type: ExpenseType
  expense?: Expense
  preset?: Partial<Form>
  /** Dépense d'une note de frais (payée de sa poche). */
  reportId?: number
  onSaved: () => void
}) {
  const { data: settings } = useApi<Record<string, string | null>>(open ? '/settings' : null)
  const { data: categories } = useApi<Category[]>(open ? '/expense-categories' : null)
  const { data: projects } = useApi<Project[]>(open ? '/projects' : null)
  const { data: collaborators } = useApi<Collaborator[]>(open && type === 'pigiste' ? '/collaborators' : null)
  const kmRate = settings?.km_rate_cents ? fromCents(Number(settings.km_rate_cents)) : undefined

  const { data: drive } = useApi<DriveStatus>(open ? '/drive/status' : null)
  const driveReady = !!drive?.connected && !!drive.folder_id
  const [f, setF] = useState<Form>(() => initialForm(type, expense, preset, kmRate))
  const [file, setFile] = useState<File | null>(null)
  const [attached, setAttached] = useState<{ name: string | null; url: string | null }>({ name: null, url: null })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setF(initialForm(type, expense, preset, kmRate))
    setFile(null)
    setAttached({ name: expense?.file_name ?? null, url: expense?.file_url ?? null })
    setError(null)
    setSaving(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense, type])
  useEffect(() => {
    if (open && !expense && kmRate) setF((s) => ({ ...s, km_rate: kmRate }))
  }, [open, expense, kmRate])

  const { data: lines } = useApi<{ id: number; description: string; amount_cents: number; julien_pct: number; number: string | null; type: string }[]>(
    open && type === 'pigiste' && f.project_id ? `/expenses/project-lines?project_id=${f.project_id}` : null,
  )

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((s) => ({ ...s, [k]: v }))
  const setSubtotal = (v: string) => setF((s) => ({ ...s, subtotal: v, ...(s.autoTax ? taxes(v) : {}) }))
  const setAutoTax = (on: boolean) => setF((s) => ({ ...s, autoTax: on, ...(on ? taxes(s.subtotal) : { gst: '', qst: '' }) }))

  const total =
    type === 'kilometrage'
      ? Math.round(Number(f.km.replace(',', '.') || 0) * toCents(f.km_rate))
      : toCents(f.subtotal) + toCents(f.gst) + toCents(f.qst) + toCents(f.tip)

  const usd = type === 'depense' && f.currency === 'USD'
  const linkedLine = lines?.find((l) => String(l.id) === f.line_id)
  const generated = !!expense?.recurring_from

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const body = {
      type,
      date: f.date,
      vendor: f.vendor,
      description: f.description,
      category_id: type === 'pigiste' ? null : f.category_id,
      project_id: f.project_id,
      currency: type === 'depense' ? f.currency : 'CAD',
      subtotal_cents: toCents(f.subtotal),
      gst_cents: toCents(f.gst),
      qst_cents: toCents(f.qst),
      tip_cents: toCents(f.tip),
      fx_subtotal_cents: toCents(f.subtotal),
      fx_gst_cents: toCents(f.gst),
      fx_qst_cents: toCents(f.qst),
      fx_tip_cents: toCents(f.tip),
      card_total_cents: f.currency === 'USD' && f.card_total ? toCents(f.card_total) : null,
      km: f.km.replace(',', '.'),
      km_rate_cents: toCents(f.km_rate),
      trip: f.trip,
      collaborator_id: f.collaborator_id,
      vendor_invoice_no: f.vendor_invoice_no,
      line_id: f.line_id,
      julien_pct: f.julien_pct === '' ? null : Number(f.julien_pct),
      status: f.status,
      due_date: f.due_date,
      paid_on: f.paid_on,
      recurrence: f.recurrence || null,
      is_capital: f.is_capital,
      rebillable: f.rebillable,
      expense_report_id: reportId ?? null,
    }
    let id = expense?.id
    try {
      if (expense) await api(`/expenses/${expense.id}`, { method: 'PATCH', body })
      else id = (await api<{ id: number }>('/expenses', { method: 'POST', body })).id
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
      return
    }
    if (file && id) {
      try {
        await uploadExpenseFile(id, file)
      } catch (err) {
        // La dépense est enregistrée ; seule la pièce jointe a échoué.
        setError(`Dépense enregistrée, mais la pièce jointe n’a pas pu être envoyée : ${(err as Error).message}`)
        setSaving(false)
        onSaved()
        return
      }
    }
    onOpenChange(false)
    onSaved()
  }

  const detach = async () => {
    if (!expense || !confirm('Retirer la pièce jointe ? Le fichier sera mis à la corbeille dans Drive.')) return
    await api(`/expenses/${expense.id}/file`, { method: 'DELETE' })
    setAttached({ name: null, url: null })
    onSaved()
  }

  const remove = async () => {
    if (!expense || !confirm('Supprimer cette dépense ?')) return
    try {
      await api(`/expenses/${expense.id}`, { method: 'DELETE' })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const visibleCategories = categories?.filter((c) => !c.hidden || String(c.id) === f.category_id)

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`${expense ? 'Modifier' : 'Nouvelle'} ${type === 'depense' ? 'dépense' : type === 'kilometrage' ? 'dépense de kilométrage' : 'facture de pigiste'}`}
      description={reportId ? 'Payée de ta poche : elle te sera remboursée avec la note de frais.' : undefined}
      footer={
        <>
          <Button type="submit" form="expense-form" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Annuler</Button>
          {expense && (
            <Button type="button" variant="ghost" className="ml-auto text-destructive" onClick={remove}>Supprimer</Button>
          )}
        </>
      }
    >
      <form id="expense-form" onSubmit={submit} className="flex flex-col gap-5">
        {/* Qui / quoi */}
        {type === 'pigiste' ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Pigiste *">
              <NativeSelect required value={f.collaborator_id} onChange={(e) => set('collaborator_id', e.target.value)}>
                <option value="">Choisir…</option>
                {collaborators?.filter((c) => c.active || String(c.id) === f.collaborator_id).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="N° de sa facture">
              <Input value={f.vendor_invoice_no} onChange={(e) => set('vendor_invoice_no', e.target.value)} />
            </Field>
          </div>
        ) : type === 'depense' ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Fournisseur *">
              <Input required autoFocus={!expense} placeholder="Figma, Apple, Bureau en Gros…" value={f.vendor} onChange={(e) => set('vendor', e.target.value)} />
            </Field>
            <Field label="Catégorie">
              <NativeSelect value={f.category_id} onChange={(e) => set('category_id', e.target.value)}>
                <option value="">—</option>
                {visibleCategories?.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </NativeSelect>
            </Field>
          </div>
        ) : (
          <Field label="Trajet *">
            <Input required autoFocus={!expense} placeholder="Studio → client (aller-retour)" value={f.trip} onChange={(e) => set('trip', e.target.value)} />
          </Field>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Date *">
            <Input type="date" required value={f.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          {type === 'kilometrage' && (
            <Field label="Catégorie">
              <NativeSelect value={f.category_id} onChange={(e) => set('category_id', e.target.value)}>
                <option value="">—</option>
                {visibleCategories?.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </NativeSelect>
            </Field>
          )}
        </div>

        <Field label="Description">
          <Input value={f.description} onChange={(e) => set('description', e.target.value)} placeholder={type === 'pigiste' ? 'Développement, retouches photo…' : ''} />
        </Field>

        {/* Montants */}
        {type === 'kilometrage' ? (
          <div className="grid grid-cols-2 gap-5">
            <Field label="Distance (km) *">
              <Input inputMode="decimal" required value={f.km} onChange={(e) => set('km', e.target.value)} />
            </Field>
            <Field label="Taux ($/km)" hint="Réglable dans Paramètres.">
              <Input inputMode="decimal" value={f.km_rate} onChange={(e) => set('km_rate', e.target.value)} />
            </Field>
          </div>
        ) : (
          <div className="flex flex-col gap-4 rounded-lg border p-4">
            {type === 'depense' && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">Devise de la facture</span>
                <NativeSelect aria-label="Devise" value={f.currency} onChange={(e) => set('currency', e.target.value as Form['currency'])} className="h-8 w-28 text-xs md:text-xs">
                  <option value="CAD">CAD</option>
                  <option value="USD">USD</option>
                </NativeSelect>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <Field label={usd ? 'Avant taxes (USD) *' : 'Avant taxes *'}>
                <Input inputMode="decimal" required value={f.subtotal} onChange={(e) => setSubtotal(e.target.value)} placeholder="0,00" />
              </Field>
              <div className="flex items-end gap-2 pb-2">
                <Switch checked={f.autoTax} onCheckedChange={setAutoTax} />
                <Label className="text-sm">Calculer TPS + TVQ</Label>
              </div>
              <Field label="TPS">
                <Input inputMode="decimal" value={f.gst} onChange={(e) => setF((s) => ({ ...s, gst: e.target.value, autoTax: false }))} placeholder="0" />
              </Field>
              <Field label="TVQ">
                <Input inputMode="decimal" value={f.qst} onChange={(e) => setF((s) => ({ ...s, qst: e.target.value, autoTax: false }))} placeholder="0" />
              </Field>
              {type === 'depense' && (
                <Field label="Pourboire">
                  <Input inputMode="decimal" value={f.tip} onChange={(e) => set('tip', e.target.value)} placeholder="0" />
                </Field>
              )}
            </div>
            {usd ? (
              <>
                <Field label="Montant débité sur la carte (CAD)" hint="Facultatif : le montant exact du relevé. Sinon, conversion au taux de la Banque du Canada du jour de la facture.">
                  <Input inputMode="decimal" value={f.card_total} onChange={(e) => set('card_total', e.target.value)} placeholder="Taux de la Banque du Canada" />
                </Field>
                {expense?.currency === 'USD' && expense.fx_rate && (
                  <p className="text-xs text-muted-foreground">
                    Taux appliqué : 1 USD = {expense.fx_rate.toLocaleString('fr-CA', { maximumFractionDigits: 4 })} CAD ({expense.fx_source === 'releve' ? 'relevé de carte' : 'Banque du Canada'}) → {formatMoney(expense.total_cents)}
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-muted-foreground">Facture sans taxes : éteins le calcul. Facture en dollars US : choisis USD en haut.</p>
            )}
          </div>
        )}
        <div className="flex items-baseline justify-between border-t pt-3">
          <span className="text-sm text-muted-foreground">{usd ? 'Total (USD)' : 'Total'}</span>
          <span className="text-lg font-semibold tabular-nums">{usd ? `${(total / 100).toLocaleString('fr-CA', { minimumFractionDigits: 2 })} US$` : formatMoney(total)}</span>
        </div>

        {/* Projet */}
        <Field label={type === 'pigiste' ? 'Projet *' : 'Projet'} hint={type === 'pigiste' ? undefined : 'Facultatif : pour suivre les coûts d’un mandat.'}>
          <NativeSelect required={type === 'pigiste'} value={f.project_id} onChange={(e) => setF((s) => ({ ...s, project_id: e.target.value, line_id: '' }))}>
            <option value="">{type === 'pigiste' ? 'Choisir un projet…' : '—'}</option>
            {projects?.map((p) => (
              <option key={p.id} value={p.id}>{p.client_company} · {p.name}</option>
            ))}
          </NativeSelect>
        </Field>

        {type === 'pigiste' && (
          <>
            <Field label="Ligne de facture client liée" hint="Sert à la marge et à savoir si le client a payé.">
              <NativeSelect
                value={f.line_id}
                disabled={!f.project_id}
                onChange={(e) => {
                  const line = lines?.find((l) => String(l.id) === e.target.value)
                  setF((s) => ({ ...s, line_id: e.target.value, julien_pct: line ? String(line.julien_pct) : s.julien_pct }))
                }}
              >
                <option value="">{f.project_id ? 'Aucune' : 'Choisis d’abord un projet'}</option>
                {lines?.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.number ?? (l.type === 'devis' ? 'Devis brouillon' : 'Facture brouillon')} · {l.description} · {formatMoney(l.amount_cents)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {expense && clientPaidBadge(expense)}

            <Field label="Imputé à" hint={linkedLine ? 'Par défaut, comme la ligne liée.' : 'Par défaut 50/50.'}>
              <NativeSelect value={f.julien_pct} onChange={(e) => set('julien_pct', e.target.value)}>
                <option value="">{linkedLine ? `Comme la ligne (${attributionLabel(linkedLine.julien_pct)})` : '50/50'}</option>
                {f.julien_pct !== '' && !attributionOptions.some((o) => String(o.value) === f.julien_pct) && (
                  <option value={f.julien_pct}>{attributionLabel(Number(f.julien_pct))}</option>
                )}
                {attributionOptions.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </NativeSelect>
            </Field>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Statut">
                <NativeSelect value={f.status} onChange={(e) => set('status', e.target.value as Form['status'])}>
                  <option value="a_payer">À payer</option>
                  <option value="payee">Payée</option>
                </NativeSelect>
              </Field>
              {f.status === 'a_payer' ? (
                <Field label="Échéance">
                  <Input type="date" value={f.due_date} onChange={(e) => set('due_date', e.target.value)} />
                </Field>
              ) : (
                <Field label="Payée le">
                  <Input type="date" value={f.paid_on} onChange={(e) => set('paid_on', e.target.value)} />
                </Field>
              )}
            </div>
          </>
        )}

        {type !== 'pigiste' && (
          <Field label="Imputé à" hint="Pour les comptes associés : à qui sert cet achat.">
            <NativeSelect value={f.julien_pct} onChange={(e) => set('julien_pct', e.target.value)}>
              {f.julien_pct !== '' && !attributionOptions.some((o) => String(o.value) === f.julien_pct) && (
                <option value={f.julien_pct}>{attributionLabel(Number(f.julien_pct))}</option>
              )}
              {attributionOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </NativeSelect>
          </Field>
        )}

        {/* Options */}
        {type === 'depense' && (
          <div className="flex flex-col gap-3">
            {!generated && !reportId && (
              <div className="flex items-center gap-3">
                <Switch checked={f.recurrence !== ''} onCheckedChange={(on) => set('recurrence', on ? 'mensuelle' : '')} />
                <Label>Récurrente (abonnement)</Label>
                {f.recurrence !== '' && (
                  <NativeSelect aria-label="Fréquence" value={f.recurrence} onChange={(e) => set('recurrence', e.target.value as Form['recurrence'])} className="ml-auto h-8 w-36 text-xs md:text-xs">
                    <option value="mensuelle">Chaque mois</option>
                    <option value="annuelle">Chaque année</option>
                  </NativeSelect>
                )}
              </div>
            )}
            {generated && <p className="text-xs text-muted-foreground">Créée automatiquement par l’abonnement. Ajuste le montant si besoin.</p>}
            <div className="flex items-center gap-3">
              <Switch checked={f.is_capital} onCheckedChange={(v) => set('is_capital', v)} />
              <Label>Immobilisation (ordinateur, équipement durable)</Label>
            </div>
            <div className="flex items-center gap-3">
              <Switch checked={f.rebillable} onCheckedChange={(v) => set('rebillable', v)} />
              <Label>Refacturable au client</Label>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <Label>Pièce jointe (PDF ou photo)</Label>
          {attached.url && !file ? (
            <div className="flex items-center gap-2 rounded-lg border p-3 text-sm">
              <Paperclip className="size-4 shrink-0 text-muted-foreground" />
              <a href={attached.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate underline">{attached.name ?? 'Fichier'}</a>
              <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
              {driveReady && (
                <label className="cursor-pointer text-xs text-muted-foreground underline">
                  Remplacer
                  <input type="file" accept="application/pdf,image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                </label>
              )}
              <Button type="button" variant="ghost" size="sm" aria-label="Retirer la pièce jointe" onClick={detach}><X /></Button>
            </div>
          ) : driveReady ? (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground hover:bg-muted/40">
              <Paperclip className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{file ? file.name : 'Choisir un fichier…'}</span>
              {file ? (
                <button type="button" className="text-xs underline" onClick={(e) => { e.preventDefault(); setFile(null) }}>Enlever</button>
              ) : (
                <span className="text-xs">→ Drive / {drive?.folder_name} / {f.date.slice(0, 4)} / {reportId ? 'Notes de frais' : type === 'pigiste' ? 'Pigistes' : 'Dépenses'}</span>
              )}
              <input type="file" accept="application/pdf,image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          ) : (
            <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              <FolderOpen className="mr-1.5 inline size-4" />
              Connecte Google Drive et choisis le dossier du studio dans{' '}
              <Link to="/parametres" className="underline" onClick={() => onOpenChange(false)}>Paramètres</Link> pour joindre des fichiers.
            </p>
          )}
        </div>

        <ErrorText>{error}</ErrorText>
      </form>
    </Sheet>
  )
}

/** Taux kilométrique et catégories (dans Paramètres). */
export function ExpenseSettings({ kmRate, onKmRate }: { kmRate: string; onKmRate: (v: string) => void }) {
  const { data: categories, reload } = useApi<Category[]>('/expense-categories')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const run = async (fn: () => Promise<unknown>) => {
    setError(null)
    try {
      await fn()
      reload()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Field label="Taux kilométrique ($/km)" hint="Valeur proposée pour chaque nouvelle dépense de kilométrage.">
        <Input inputMode="decimal" className="w-32" value={kmRate} onChange={(e) => onKmRate(e.target.value)} />
      </Field>
      <div>
        <Label className="mb-2 block">Catégories de dépenses</Label>
        <div className="flex flex-col divide-y rounded-lg border">
          {categories?.map((c) => (
            <div key={c.id} className={cn('flex items-center gap-2 px-3 py-2 text-sm', c.hidden && 'text-muted-foreground')}>
              <Input
                aria-label="Nom de la catégorie"
                defaultValue={c.name}
                className="h-8 flex-1 border-transparent shadow-none hover:border-input"
                onBlur={(e) => e.target.value.trim() !== c.name && run(() => api(`/expense-categories/${c.id}`, { method: 'PATCH', body: { name: e.target.value } }))}
              />
              <span className="w-24 text-right text-xs text-muted-foreground">{c.used ? `${c.used} dépense${c.used > 1 ? 's' : ''}` : ''}</span>
              {c.used ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => run(() => api(`/expense-categories/${c.id}`, { method: 'PATCH', body: { hidden: !c.hidden } }))}>
                  {c.hidden ? 'Afficher' : 'Masquer'}
                </Button>
              ) : (
                <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => run(() => api(`/expense-categories/${c.id}`, { method: 'DELETE' }))}>
                  Supprimer
                </Button>
              )}
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <Input placeholder="Nouvelle catégorie" value={name} onChange={(e) => setName(e.target.value)} className="max-w-xs"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (name.trim()) run(() => api('/expense-categories', { method: 'POST', body: { name } }).then(() => setName('')))
              }
            }}
          />
          <Button type="button" variant="outline" disabled={!name.trim()} onClick={() => run(() => api('/expense-categories', { method: 'POST', body: { name } }).then(() => setName('')))}>
            <Plus /> Ajouter
          </Button>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
    </div>
  )
}

/** Factures d'un pigiste (fiche pigiste). */
export function CollaboratorInvoices({ collaboratorId }: { collaboratorId: number }) {
  const { data, reload } = useApi<Expense[]>(`/expenses?type=pigiste&collaborator_id=${collaboratorId}`)
  const [sheet, setSheet] = useState<{ expense?: Expense } | null>(null)
  const year = String(new Date().getFullYear())
  const due = (data ?? []).filter((e) => e.status === 'a_payer').reduce((s, e) => s + e.total_cents, 0)
  const paidYear = (data ?? []).filter((e) => e.status === 'payee' && e.paid_on?.startsWith(year)).reduce((s, e) => s + e.subtotal_cents, 0)

  return (
    <Card className="gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Factures</h2>
        <Button variant="outline" size="sm" onClick={() => setSheet({})}><Plus /> Nouvelle facture</Button>
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-3 text-sm">
        <div><div className="text-xs text-muted-foreground">À payer</div><div className={cn('font-medium tabular-nums', due > 0 && 'text-amber-700')}>{formatMoney(due)}</div></div>
        <div><div className="text-xs text-muted-foreground">Payé en {year} (avant taxes, pour le T4A)</div><div className="font-medium tabular-nums">{formatMoney(paidYear)}</div></div>
      </div>
      {data && data.length === 0 && <p className="text-sm text-muted-foreground">Aucune facture pour l’instant.</p>}
      {data && data.length > 0 && (
        <div className="flex flex-col divide-y">
          {data.map((e) => (
            <button key={e.id} type="button" onClick={() => setSheet({ expense: e })} className="flex items-center justify-between gap-3 py-2.5 text-left text-sm hover:bg-muted/40">
              <div className="min-w-0">
                <div className="truncate font-medium">{e.client_company} · {e.project_name}</div>
                <div className="text-xs text-muted-foreground">
                  {formatDate(e.date, 'short')}{e.vendor_invoice_no ? ` · n° ${e.vendor_invoice_no}` : ''}{e.description ? ` · ${e.description}` : ''}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="tabular-nums">{formatMoney(e.total_cents)}</span>
                {e.status === 'a_payer' ? <Badge variant="warning">À payer</Badge> : <Badge variant="success">Payée</Badge>}
              </div>
            </button>
          ))}
        </div>
      )}
      <ExpenseSheet
        open={!!sheet}
        onOpenChange={(o) => !o && setSheet(null)}
        type="pigiste"
        expense={sheet?.expense}
        preset={{ collaborator_id: String(collaboratorId) }}
        onSaved={reload}
      />
    </Card>
  )
}

/** Connexion Google Drive (Paramètres). */
export function DriveSettings() {
  const [params, setParams] = useSearchParams()
  const { data: status, reload } = useApi<DriveStatus>('/drive/status')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const flag = params.get('drive')

  const choose = async () => {
    if (!status) return
    setError(null)
    setBusy(true)
    try {
      const folder = await pickFolder(status)
      if (folder) {
        await api('/drive/folder', { method: 'PUT', body: folder })
        reload()
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (flag === 'refuse') setError('Google n’a pas donné l’accès au Drive : coche l’autorisation Drive lors de la connexion.')
    if (flag === 'erreur') setError('Google n’a pas renvoyé d’accès durable. Réessaie « Connecter Google Drive ».')
    if (flag) setParams({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flag])

  if (!status) return null
  return (
    <div className="flex flex-col gap-4 text-sm">
      {!status.connected ? (
        <>
          <p className="text-muted-foreground">
            Les reçus et factures joints aux dépenses sont rangés dans un dossier de votre Google Drive (un sous-dossier par année : « 2026 / Dépenses », « 2026 / Pigistes »…).
            Le portail ne voit que les fichiers qu’il a lui-même créés.
          </p>
          <div><Button render={<a href="/api/auth/drive" />}>Connecter Google Drive</Button></div>
        </>
      ) : (
        <>
          <div className="grid gap-2 rounded-lg bg-muted/50 p-3">
            <div><span className="text-muted-foreground">Compte : </span>{status.email ?? '—'}</div>
            <div><span className="text-muted-foreground">Dossier : </span>{status.folder_name ?? <span className="text-amber-700">pas encore choisi</span>}</div>
          </div>
          {flag === 'choisir' && !status.folder_id && <p className="text-emerald-700">Drive connecté. Choisis maintenant le dossier du studio.</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={choose} disabled={busy}><FolderOpen /> {status.folder_id ? 'Changer de dossier' : 'Choisir le dossier'}</Button>
            <Button type="button" variant="ghost" onClick={async () => { if (confirm('Déconnecter Google Drive ? Les fichiers restent dans le Drive.')) { await api('/drive', { method: 'DELETE' }); reload() } }}>
              Déconnecter
            </Button>
          </div>
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
