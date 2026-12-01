import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Car, ChevronDown, ChevronRight, Paperclip, Plus, Printer, Receipt, Trash2 } from 'lucide-react'
import '@/components/document-paper.css'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, NativeSelect } from '@/components/ui/input'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { Sheet } from '@/components/ui/sheet'
import { EmptyState, ErrorText, Field, PageHeader } from '@/components/page'
import { api, useApi } from '@/lib/api'
import { formatAmount, formatDate, partyLines, paymentMethods, type Party } from '@/lib/documents'
import { fromCents, toCents } from '@/lib/money'
import { cn, formatMoney } from '@/lib/utils'
import { ExpenseSheet, type Expense, type ExpenseType } from '@/pages/expenses'

type Status = 'brouillon' | 'soumise' | 'approuvee' | 'remboursee'

type Report = {
  id: number
  number: string
  user_id: number
  user_name: string
  user_code: 'julien' | 'manon'
  title: string | null
  status: Status
  approved_by_name: string | null
  approved_at: string | null
  reimbursed_on: string | null
  reimbursed_method: string | null
  reimbursed_cents: number | null
  created_at: string
  subtotal_cents: number
  gst_cents: number
  qst_cents: number
  tip_cents: number
  total_cents: number
  expense_count: number
  first_date: string | null
  last_date: string | null
}
type ReportFull = Report & { expenses: Expense[] }
type User = { id: number; code: string; name: string }
type Me = { id: number; name: string }

const statusInfo: Record<Status, { label: string; tone: 'muted' | 'warning' | 'secondary' | 'success' }> = {
  brouillon: { label: 'Brouillon', tone: 'muted' },
  soumise: { label: 'À approuver', tone: 'warning' },
  approuvee: { label: 'À rembourser', tone: 'secondary' },
  remboursee: { label: 'Remboursée', tone: 'success' },
}

const period = (r: Pick<Report, 'first_date' | 'last_date'>) =>
  r.first_date ? (r.first_date === r.last_date ? formatDate(r.first_date) : `${formatDate(r.first_date, 'short')} → ${formatDate(r.last_date, 'short')}`) : '—'

/* ------------------------------------------------------------------ */
/* Liste                                                               */
/* ------------------------------------------------------------------ */

export function ExpenseReportsList() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [userFilter, setUserFilter] = useState('')
  const { data: users } = useApi<User[]>('/users')
  const { data: me } = useApi<Me>('/me')
  const { data, error, loading } = useApi<Report[]>(`/expense-reports?user_id=${userFilter}`)
  const [creating, setCreating] = useState(params.get('nouveau') === '1')
  const [title, setTitle] = useState('')
  const [owner, setOwner] = useState('')
  const [saving, setSaving] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  useEffect(() => {
    if (params.get('nouveau')) setParams({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (creating) {
      setTitle('')
      setOwner(me ? String(me.id) : '')
      setCreateError(null)
    }
  }, [creating, me])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const r = await api<{ id: number }>('/expense-reports', { method: 'POST', body: { title, user_id: Number(owner) || undefined } })
      navigate(`/notes-de-frais/${r.id}`)
    } catch (err) {
      setCreateError((err as Error).message)
      setSaving(false)
    }
  }

  const due = (data ?? []).filter((r) => r.status !== 'remboursee' && r.status !== 'brouillon')

  return (
    <>
      <PageHeader
        title="Notes de frais"
        description="Les dépenses d’affaires payées avec votre carte perso. L’autre associé approuve, puis la compagnie rembourse."
        actions={<Button onClick={() => setCreating(true)}><Plus /> Nouvelle note de frais</Button>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <NativeSelect aria-label="Associé" value={userFilter} onChange={(e) => setUserFilter(e.target.value)} className="w-44">
          <option value="">Les deux associés</option>
          {users?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </NativeSelect>
      </div>

      {due.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {users?.map((u) => {
            const owed = due.filter((r) => r.user_id === u.id).reduce((s, r) => s + r.total_cents, 0)
            return (
              <Card key={u.id} className="gap-1 p-4">
                <div className="text-xs text-muted-foreground">Dû à {u.name}</div>
                <div className={cn('text-lg font-semibold tabular-nums', owed > 0 && 'text-amber-700')}>{formatMoney(owed)}</div>
              </Card>
            )
          })}
        </div>
      )}

      <ErrorText>{error}</ErrorText>
      {data && data.length === 0 && !loading && <EmptyState>Aucune note de frais pour l’instant.</EmptyState>}
      {data && data.length > 0 && (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Note</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Associé</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Période</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
                <th className="px-4 py-2.5 font-medium">Statut</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.map((r) => (
                <tr key={r.id} onClick={() => navigate(`/notes-de-frais/${r.id}`)} className="cursor-pointer hover:bg-muted/40">
                  <td className="px-4 py-3">
                    <div className="font-medium tabular-nums">{r.number}</div>
                    <div className="text-muted-foreground">{r.title ?? `${r.expense_count} dépense${r.expense_count > 1 ? 's' : ''}`}</div>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">{r.user_name}</td>
                  <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">{period(r)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{formatMoney(r.total_cents)}</td>
                  <td className="px-4 py-3"><Badge variant={statusInfo[r.status].tone}>{statusInfo[r.status].label}</Badge></td>
                  <td className="pr-3 text-muted-foreground"><ChevronRight className="size-4" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Sheet
        open={creating}
        onOpenChange={setCreating}
        title="Nouvelle note de frais"
        footer={
          <>
            <Button type="submit" form="report-form" disabled={saving}>{saving ? 'Création…' : 'Créer'}</Button>
            <Button type="button" variant="ghost" onClick={() => setCreating(false)}>Annuler</Button>
          </>
        }
      >
        <form id="report-form" onSubmit={create} className="flex flex-col gap-5">
          <Field label="Titre" hint="Ex. « Décembre 2026 » ou « Voyage Paris — janvier ».">
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Associé qui a payé">
            <NativeSelect value={owner} onChange={(e) => setOwner(e.target.value)}>
              {users?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </NativeSelect>
          </Field>
          <p className="text-sm text-muted-foreground">Le numéro (H1Y-NF-…) est attribué à la création. Tu ajoutes ensuite les dépenses et leurs reçus.</p>
          <ErrorText>{createError}</ErrorText>
        </form>
      </Sheet>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Fiche                                                               */
/* ------------------------------------------------------------------ */

export function ExpenseReportDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: r, error, reload } = useApi<ReportFull>(`/expense-reports/${id}`)
  const { data: me } = useApi<Me>('/me')
  const [sheet, setSheet] = useState<{ type: ExpenseType; expense?: Expense } | null>(null)
  const [reimburse, setReimburse] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState<string | null>(null)

  if (error) return <ErrorText>{error}</ErrorText>
  if (!r) return null

  const draft = r.status === 'brouillon'
  const isOwner = me?.id === r.user_id
  const act = async (action: string, extra?: Record<string, unknown>) => {
    setActionError(null)
    try {
      await api(`/expense-reports/${r.id}/status`, { method: 'POST', body: { action, ...extra } })
      reload()
    } catch (err) {
      setActionError((err as Error).message)
    }
  }
  const remove = async () => {
    if (!confirm(`Supprimer la note ${r.number} et ses dépenses ? Les reçus seront mis à la corbeille dans Drive.`)) return
    try {
      await api(`/expense-reports/${r.id}`, { method: 'DELETE' })
      navigate('/notes-de-frais')
    } catch (err) {
      setActionError((err as Error).message)
    }
  }
  const saveTitle = async () => {
    if (editTitle === null) return
    await api(`/expense-reports/${r.id}`, { method: 'PATCH', body: { title: editTitle } })
    setEditTitle(null)
    reload()
  }

  return (
    <>
      <PageHeader
        back="/notes-de-frais"
        title={<span className="flex flex-wrap items-center gap-3">Note de frais {r.number} <Badge variant={statusInfo[r.status].tone}>{statusInfo[r.status].label}</Badge></span>}
        description={
          draft && editTitle !== null ? (
            <span className="flex gap-2">
              <Input autoFocus value={editTitle} onChange={(e) => setEditTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveTitle()} className="h-8 max-w-sm" />
              <Button size="sm" onClick={saveTitle}>OK</Button>
            </span>
          ) : (
            <span>
              {r.user_name}{r.title ? ` · ${r.title}` : ''}
              {draft && <button className="ml-2 text-xs underline" onClick={() => setEditTitle(r.title ?? '')}>Renommer</button>}
            </span>
          )
        }
        actions={
          <>
            <Button variant="outline" render={<Link to={`/notes-de-frais/${r.id}/imprimer`} />}><Printer /> PDF</Button>
            <Menu>
              <MenuTrigger render={<Button variant="outline" />}>Plus <ChevronDown /></MenuTrigger>
              <MenuContent align="end">
                {!draft && <MenuItem onClick={() => confirm('Remettre la note en brouillon ? L’approbation et le remboursement seront annulés.') && act('brouillon')}>Remettre en brouillon</MenuItem>}
                {draft && <MenuItem onClick={remove} className="text-destructive [&_svg]:text-destructive"><Trash2 /> Supprimer la note</MenuItem>}
              </MenuContent>
            </Menu>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">Dépenses</h2>
            {draft && (
              <Menu>
                <MenuTrigger render={<Button variant="outline" size="sm" />}><Plus /> Ajouter <ChevronDown /></MenuTrigger>
                <MenuContent align="end">
                  <MenuItem onClick={() => setSheet({ type: 'depense' })}><Receipt /> Dépense</MenuItem>
                  <MenuItem onClick={() => setSheet({ type: 'kilometrage' })}><Car /> Kilométrage</MenuItem>
                </MenuContent>
              </Menu>
            )}
          </div>
          {r.expenses.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune dépense. Ajoute les achats payés avec ta carte perso, avec leur reçu.</p>
          ) : (
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2 font-medium">Date</th>
                    <th className="px-2 py-2 font-medium">Fournisseur</th>
                    <th className="hidden px-2 py-2 text-right font-medium sm:table-cell">Taxes</th>
                    <th className="px-2 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {r.expenses.map((e) => (
                    <tr key={e.id} onClick={() => setSheet({ type: e.type, expense: e })} className="cursor-pointer hover:bg-muted/40">
                      <td className="px-2 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">{formatDate(e.date, 'short')}</td>
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-1.5 font-medium">
                          {e.type === 'kilometrage' ? 'Kilométrage' : e.vendor}
                          {e.file_url && <Paperclip className="size-3.5 text-muted-foreground" aria-label="Reçu joint" />}
                        </div>
                        <div className="text-muted-foreground">
                          {e.type === 'kilometrage' ? `${e.trip ?? ''} · ${String(e.km).replace('.', ',')} km` : [e.category_name, e.description].filter(Boolean).join(' · ')}
                        </div>
                      </td>
                      <td className="hidden px-2 py-2.5 text-right tabular-nums text-muted-foreground sm:table-cell">{formatMoney(e.gst_cents + e.qst_cents)}</td>
                      <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">{formatMoney(e.total_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {r.expenses.some((e) => !e.file_url) && (
            <p className="text-xs text-amber-700">Il manque des reçus : sans reçu, les taxes ne sont pas récupérables.</p>
          )}
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="gap-3">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">À rembourser à {r.user_name}</span>
            </div>
            <div className="text-2xl font-semibold tabular-nums">{formatMoney(r.total_cents)}</div>
            <dl className="grid grid-cols-2 gap-1 text-sm">
              <dt className="text-muted-foreground">Avant taxes</dt><dd className="text-right tabular-nums">{formatMoney(r.subtotal_cents)}</dd>
              <dt className="text-muted-foreground">TPS</dt><dd className="text-right tabular-nums">{formatMoney(r.gst_cents)}</dd>
              <dt className="text-muted-foreground">TVQ</dt><dd className="text-right tabular-nums">{formatMoney(r.qst_cents)}</dd>
              {r.tip_cents > 0 && <><dt className="text-muted-foreground">Pourboires</dt><dd className="text-right tabular-nums">{formatMoney(r.tip_cents)}</dd></>}
            </dl>
          </Card>

          <Card className="gap-3">
            <h2 className="font-semibold">Étapes</h2>
            <ol className="flex flex-col gap-2 text-sm">
              <Step done={!draft} label="Soumise" />
              <Step done={r.status === 'approuvee' || r.status === 'remboursee'} label={r.approved_by_name ? `Approuvée par ${r.approved_by_name} le ${formatDate(r.approved_at)}` : 'Approuvée par l’autre associé'} />
              <Step done={r.status === 'remboursee'} label={r.reimbursed_on ? `Remboursée le ${formatDate(r.reimbursed_on)}${r.reimbursed_method ? ` (${paymentMethods[r.reimbursed_method as keyof typeof paymentMethods] ?? r.reimbursed_method})` : ''}` : 'Remboursée par la compagnie'} />
            </ol>
            {draft && <Button disabled={!r.expenses.length} onClick={() => act('soumettre')}>Soumettre pour approbation</Button>}
            {r.status === 'soumise' &&
              (isOwner ? (
                <p className="text-sm text-muted-foreground">En attente de l’approbation de l’autre associé.</p>
              ) : (
                <Button onClick={() => act('approuver')}>Approuver la note</Button>
              ))}
            {r.status === 'approuvee' && <Button onClick={() => setReimburse(true)}>Marquer remboursée</Button>}
            <ErrorText>{actionError}</ErrorText>
          </Card>
        </div>
      </div>

      <ExpenseSheet
        open={!!sheet}
        onOpenChange={(o) => !o && setSheet(null)}
        type={sheet?.type ?? 'depense'}
        expense={sheet?.expense}
        reportId={draft ? r.id : undefined}
        onSaved={reload}
      />
      <ReimburseSheet open={reimburse} onOpenChange={setReimburse} report={r} onDone={(extra) => act('rembourser', extra)} />
    </>
  )
}

function Step({ done, label }: { done: boolean; label: string }) {
  return (
    <li className={cn('flex items-center gap-2', !done && 'text-muted-foreground')}>
      <span className={cn('size-2 rounded-full', done ? 'bg-emerald-600' : 'bg-muted-foreground/30')} />
      {label}
    </li>
  )
}

function ReimburseSheet({ open, onOpenChange, report, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; report: Report; onDone: (extra: Record<string, unknown>) => void }) {
  const [date, setDate] = useState('')
  const [method, setMethod] = useState('interac')
  const [amount, setAmount] = useState('')
  useEffect(() => {
    if (open) {
      setDate(new Date().toISOString().slice(0, 10))
      setAmount(fromCents(report.total_cents))
    }
  }, [open, report.total_cents])
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Rembourser ${report.user_name}`}
      description="Le virement de la compagnie vers l’associé. Il solde ce que la compagnie lui doit, sans toucher à son solde d’associé."
      footer={
        <>
          <Button onClick={() => { onDone({ date, method, amount_cents: toCents(amount) }); onOpenChange(false) }}>Enregistrer le remboursement</Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Annuler</Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Méthode">
          <NativeSelect value={method} onChange={(e) => setMethod(e.target.value)}>
            {Object.entries(paymentMethods).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Montant"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      </div>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* PDF (gabarit H1Y)                                                   */
/* ------------------------------------------------------------------ */

export function ExpenseReportPrint() {
  const { id } = useParams()
  const { data: r } = useApi<ReportFull>(`/expense-reports/${id}`)
  const { data: settings } = useApi<Record<string, string | null>>('/settings')
  useEffect(() => {
    if (r) document.title = `Note de frais ${r.number} — ${r.user_name}`
  }, [r])
  if (!r || !settings) return null

  const studio: Party = {
    company: settings.studio_name ?? 'Studio H1Y inc.',
    address_line1: settings.address_line1,
    address_line2: settings.address_line2,
    city: settings.city,
    province: settings.province,
    postal_code: settings.postal_code,
  } as Party
  const km = r.expenses.filter((e) => e.type === 'kilometrage').reduce((s, e) => s + e.total_cents, 0)
  const withReceipt = r.expenses.filter((e) => e.file_url).length

  return (
    <div className="min-h-svh bg-muted/40 print:bg-white">
      <div className="print-hidden sticky top-0 z-10 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-[52rem] items-center justify-between gap-3 px-4 py-3">
          <Link to={`/notes-de-frais/${r.id}`} className="text-sm text-muted-foreground underline">← Retour à la note</Link>
          <Button onClick={() => window.print()}><Printer /> Imprimer / PDF</Button>
        </div>
      </div>
      <div className="mx-auto my-6 max-w-[52rem] shadow-sm print:my-0 print:max-w-none print:shadow-none">
        <article className="doc">
          <div className="doc-page">
            <header className="doc-head">
              <h1 className="doc-title doc-c1">
                <span className="doc-title-t is-type">Note de frais</span>
                <span className="doc-title-t">{r.number}</span>
              </h1>
              <div className="doc-head-col doc-c2">
                <div className="doc-party">
                  <div className="doc-labeled"><span className="doc-label">De</span><span className="doc-t">{r.user_name}</span></div>
                  {r.title && <div className="doc-t doc-gray">{r.title}</div>}
                </div>
                <div className="doc-labeled"><span className="doc-label">Date</span><span className="doc-t">{(r.last_date ?? r.created_at).slice(0, 10)}</span></div>
              </div>
              <div className="doc-party doc-c2">
                <div className="doc-labeled"><span className="doc-label">À</span><span className="doc-t">{studio.company}</span></div>
                <div className="doc-t doc-pre">{partyLines(studio).join('\n')}</div>
              </div>
            </header>

            <div className="doc-content">
              <div className="doc-lines">
                <section className="doc-section">
                  <div className="doc-row-flex doc-section-head">
                    <div className="doc-c1 doc-section-t">Dépenses</div>
                    <div className="doc-c2 doc-label">Avant taxes</div>
                    <div className="doc-c3"><span className="doc-label">TPS + TVQ</span></div>
                    <div className="doc-c4"><span className="doc-label">Total</span></div>
                  </div>
                  {r.expenses.map((e) => (
                    <div key={e.id} className="doc-row-flex doc-line">
                      <div className="doc-c1 doc-desc">
                        <div className="doc-t">{e.date} — {e.type === 'kilometrage' ? `Kilométrage : ${e.trip ?? ''}` : e.vendor}</div>
                        <div className="doc-t doc-gray doc-pre">
                          {e.type === 'kilometrage'
                            ? `${String(e.km).replace('.', ',')} km × ${formatAmount(e.km_rate_cents ?? 0)}`
                            : [e.category_name, e.description, e.project_name && `Projet : ${e.client_company} · ${e.project_name}`].filter(Boolean).join('\n')}
                        </div>
                      </div>
                      <div className="doc-c2 doc-t doc-nowrap">{formatAmount(e.subtotal_cents)}</div>
                      <div className="doc-c3"><span className="doc-t doc-nowrap">{formatAmount(e.gst_cents + e.qst_cents)}</span></div>
                      <div className="doc-c4"><span className="doc-t doc-nowrap">{formatAmount(e.total_cents)}</span></div>
                    </div>
                  ))}
                </section>

                <div className="doc-totals">
                  <div className="doc-totals-info">
                    <div className="doc-pair doc-t"><span>Avant taxes</span><span>{formatAmount(r.subtotal_cents - km)}</span></div>
                    {km > 0 && <div className="doc-pair doc-t"><span>Kilométrage</span><span>{formatAmount(km)}</span></div>}
                    <div className="doc-pair doc-t"><span>TPS</span><span>{formatAmount(r.gst_cents)}</span></div>
                    <div className="doc-pair doc-t"><span>TVQ</span><span>{formatAmount(r.qst_cents)}</span></div>
                    {r.tip_cents > 0 && <div className="doc-pair doc-t"><span>Pourboires</span><span>{formatAmount(r.tip_cents)}</span></div>}
                  </div>
                  <div className="doc-total doc-pair doc-total-t"><span>À rembourser</span><span>{formatAmount(r.total_cents)}</span></div>
                </div>
              </div>

              <footer className="doc-footer">
                <div className="doc-foot-block">
                  <div className="doc-foot-t is-title">Approbation</div>
                  <div className="doc-foot-t">
                    {r.approved_by_name ? `Approuvée par ${r.approved_by_name} le ${formatDate(r.approved_at)}.` : 'Non approuvée.'}
                    {r.reimbursed_on ? `\nRemboursée le ${formatDate(r.reimbursed_on)} : ${formatAmount(r.reimbursed_cents ?? r.total_cents)}.` : ''}
                  </div>
                </div>
                <div className="doc-foot-block">
                  <div className="doc-foot-t is-title">Reçus</div>
                  <div className="doc-foot-t">
                    {withReceipt} reçu{withReceipt > 1 ? 's' : ''} sur {r.expenses.length}, dans Google Drive : {(r.last_date ?? r.created_at).slice(0, 4)} / Notes de frais.
                  </div>
                </div>
              </footer>
            </div>
          </div>
        </article>
      </div>
    </div>
  )
}
