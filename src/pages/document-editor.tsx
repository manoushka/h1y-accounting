import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, NativeSelect, Textarea } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs'
import { ErrorText, Field, PageHeader } from '@/components/page'
import { DocumentPaper, sellerFromSettings } from '@/components/document-paper'
import { api, useApi } from '@/lib/api'
import { attributionLabel, attributionOptions, docLabel, docPath, totals, units, type DocFull, type DocLine, type DocType } from '@/lib/documents'
import { cn, formatMoney } from '@/lib/utils'
import type { Client } from '@/pages/clients'
import type { Project } from '@/pages/projects'

type EditLine = {
  key: string
  description: string
  details: string
  quantity: string
  unit: string
  price: string // en dollars, tel que tapé
  julien_pct: number
}

/** Un bloc de l'éditeur : une section (titre facultatif) et ses lignes. */
type EditSection = { key: string; title: string; lines: EditLine[] }

const NEW_PROJECT = '__nouveau__'
let keySeq = 0
const newKey = () => `l${++keySeq}`

const toCents = (s: string) => {
  const n = Number(String(s).replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}
const toQty = (s: string) => {
  const n = Number(String(s).replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}
const fromCents = (c: number) => (c / 100).toFixed(2).replace(/\.00$/, '').replace('.', ',')

const blankItem = (): EditLine => ({ key: newKey(), description: '', details: '', quantity: '1', unit: 'h', price: '', julien_pct: 50 })
const blankSection = (): EditSection => ({ key: newKey(), title: '', lines: [blankItem()] })

const todayIso = () => new Date().toISOString().slice(0, 10)
const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00`)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Sections de l'éditeur → lignes à plat (un marqueur de section devant chaque bloc). */
function toDocLines(sections: EditSection[]): DocLine[] {
  const out: DocLine[] = []
  for (const s of sections) {
    out.push({ kind: 'section', description: s.title.trim(), details: null, quantity: 0, unit: null, unit_price_cents: 0, amount_cents: 0, julien_pct: 50 })
    for (const l of s.lines) {
      out.push({
        kind: 'item',
        description: l.description,
        details: l.details || null,
        quantity: toQty(l.quantity),
        unit: l.unit || null,
        unit_price_cents: toCents(l.price),
        amount_cents: Math.round(toQty(l.quantity) * toCents(l.price)),
        julien_pct: l.julien_pct,
      })
    }
  }
  return out
}

/** Lignes à plat → sections (les lignes avant la 1re section forment un bloc sans titre). */
function toSections(lines: DocLine[]): EditSection[] {
  const out: EditSection[] = []
  for (const l of lines) {
    if (l.kind === 'section') out.push({ key: newKey(), title: l.description, lines: [] })
    else {
      if (!out.length) out.push({ key: newKey(), title: '', lines: [] })
      out[out.length - 1].lines.push({
        key: newKey(),
        description: l.description,
        details: l.details ?? '',
        quantity: String(l.quantity).replace('.', ','),
        unit: l.unit ?? '',
        price: fromCents(l.unit_price_cents),
        julien_pct: l.julien_pct,
      })
    }
  }
  for (const s of out) if (!s.lines.length) s.lines.push(blankItem())
  return out.length ? out : [blankSection()]
}

/** Julien / Manon / 50/50. Un % personnalisé existant est conservé (modifiable depuis la fiche). */
function AttributionSelect({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const preset = attributionOptions.some((o) => o.value === value)
  return (
    <NativeSelect aria-label="Attribution" value={String(value)} onChange={(e) => onChange(Number(e.target.value))} className="px-2 pr-6">
      {attributionOptions.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
      {!preset && <option value={value}>{attributionLabel(value)}</option>}
    </NativeSelect>
  )
}

/** Colonnes de l'éditeur : description | qté | unité | prix | montant | attribution | actions */
const cols = 'lg:grid-cols-[minmax(0,1fr)_3.25rem_3.75rem_6.25rem_7.5rem_6.5rem_4.5rem]'

export function DocumentEditor({ type }: { type: DocType }) {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { data: existing } = useApi<DocFull>(id ? `/documents/${id}` : null)
  const { data: settings } = useApi<Record<string, string | null>>('/settings')
  const { data: clients } = useApi<Client[]>('/clients')

  const [clientId, setClientId] = useState(params.get('client') ?? '')
  const [projectId, setProjectId] = useState(params.get('projet') ?? '')
  const [newProject, setNewProject] = useState('')
  const [title, setTitle] = useState('')
  const [issueDate, setIssueDate] = useState(todayIso())
  const [endDate, setEndDate] = useState('')
  const [taxable, setTaxable] = useState(true)
  const [legalFooter, setLegalFooter] = useState(type === 'facture')
  const [depositPct, setDepositPct] = useState('')
  const [notes, setNotes] = useState('')
  const [terms, setTerms] = useState('')
  const [sections, setSections] = useState<EditSection[]>([blankSection()])
  const [ready, setReady] = useState(!id)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const { data: projects } = useApi<Project[]>(clientId ? `/projects?client_id=${clientId}` : null)
  const isQuote = type === 'devis'

  // Valeurs par défaut d'un nouveau document (paramètres du studio).
  useEffect(() => {
    if (id || !settings) return
    setNotes((isQuote ? settings.quote_notes : settings.invoice_notes) ?? '')
    setTerms((isQuote ? settings.quote_terms : settings.invoice_terms) ?? '')
    setEndDate(addDays(todayIso(), Number((isQuote ? settings.quote_validity_days : settings.payment_terms_days) ?? 30)))
    if (isQuote) setDepositPct('40')
  }, [id, settings, isQuote])

  // Si on arrive depuis un projet : retrouve son client.
  useEffect(() => {
    const pid = params.get('projet')
    if (!id && pid && !params.get('client')) {
      api<Project>(`/projects/${pid}`).then((p) => setClientId(String(p.client_id))).catch(() => {})
    }
  }, [id, params])

  // Un seul projet en cours pour ce client : on le présélectionne.
  useEffect(() => {
    if (id || projectId || !projects) return
    const active = projects.filter((p) => p.status === 'en_cours' || p.status === 'prospect')
    if (active.length === 1) setProjectId(String(active[0].id))
    else if (projects.length === 0) setProjectId(NEW_PROJECT)
  }, [projects, projectId, id])

  // Modification d'un brouillon existant.
  useEffect(() => {
    if (!existing) return
    if (existing.status !== 'brouillon') {
      navigate(`${docPath[existing.type]}/${existing.id}`, { replace: true })
      return
    }
    setClientId(String(existing.client_id))
    setProjectId(String(existing.project_id))
    setTitle(existing.title ?? '')
    setIssueDate(existing.issue_date ?? todayIso())
    setEndDate((isQuote ? existing.valid_until : existing.due_date) ?? '')
    setTaxable(!!existing.taxable)
    setLegalFooter(!!existing.show_legal_footer)
    setDepositPct(existing.deposit_pct != null ? String(existing.deposit_pct) : '')
    setNotes(existing.notes ?? '')
    setTerms(existing.terms ?? '')
    setSections(toSections(existing.lines))
    setReady(true)
  }, [existing, isQuote, navigate])

  const docLines = useMemo(() => toDocLines(sections), [sections])
  const t = useMemo(() => totals(docLines, taxable), [docLines, taxable])
  const split = useMemo(() => {
    let j = 0
    for (const l of docLines) if (l.kind === 'item') j += Math.round((l.amount_cents * l.julien_pct) / 100)
    return { julien: j, manon: t.subtotal - j }
  }, [docLines, t.subtotal])

  // Lignes d'une section
  const updateLine = (sk: string, lk: string, patch: Partial<EditLine>) =>
    setSections((ss) => ss.map((s) => (s.key !== sk ? s : { ...s, lines: s.lines.map((l) => (l.key === lk ? { ...l, ...patch } : l)) })))
  const moveLine = (sk: string, i: number, dir: -1 | 1) =>
    setSections((ss) =>
      ss.map((s) => {
        if (s.key !== sk) return s
        const j = i + dir
        if (j < 0 || j >= s.lines.length) return s
        const lines = [...s.lines]
        ;[lines[i], lines[j]] = [lines[j], lines[i]]
        return { ...s, lines }
      }),
    )
  // Une section garde toujours au moins une ligne (vierge si on supprime la dernière).
  const removeLine = (sk: string, lk: string) =>
    setSections((ss) =>
      ss.map((s) => {
        if (s.key !== sk) return s
        const lines = s.lines.filter((l) => l.key !== lk)
        return { ...s, lines: lines.length ? lines : [blankItem()] }
      }),
    )
  const addLine = (sk: string) => setSections((ss) => ss.map((s) => (s.key !== sk ? s : { ...s, lines: [...s.lines, blankItem()] })))
  // Sections
  const updateSection = (sk: string, title: string) => setSections((ss) => ss.map((s) => (s.key === sk ? { ...s, title } : s)))
  const moveSection = (i: number, dir: -1 | 1) =>
    setSections((ss) => {
      const j = i + dir
      if (j < 0 || j >= ss.length) return ss
      const copy = [...ss]
      ;[copy[i], copy[j]] = [copy[j], copy[i]]
      return copy
    })
  const removeSection = (sk: string) => {
    const s = sections.find((x) => x.key === sk)
    const filled = s?.lines.some((l) => l.description || l.price)
    if (filled && !window.confirm('Supprimer cette section et toutes ses lignes ?')) return
    setSections((ss) => (ss.length > 1 ? ss.filter((x) => x.key !== sk) : [blankSection()]))
  }

  const client = clients?.find((c) => String(c.id) === clientId)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      let pid = projectId
      if (pid === NEW_PROJECT) {
        if (!newProject.trim()) throw new Error('Donne un nom au nouveau projet.')
        const p = await api<{ id: number }>('/projects', { method: 'POST', body: { client_id: Number(clientId), name: newProject.trim(), status: 'en_cours' } })
        pid = String(p.id)
        setProjectId(pid)
      }
      if (!pid) throw new Error('Choisis un projet.')
      const body = {
        type,
        project_id: Number(pid),
        title,
        issue_date: issueDate,
        [isQuote ? 'valid_until' : 'due_date']: endDate,
        taxable,
        show_legal_footer: isQuote ? legalFooter : true,
        deposit_pct: isQuote ? depositPct : null,
        notes,
        terms,
        lines: docLines,
      }
      if (id) {
        await api(`/documents/${id}`, { method: 'PATCH', body })
        navigate(`${docPath[type]}/${id}`)
      } else {
        const row = await api<{ id: number }>('/documents', { method: 'POST', body })
        navigate(`${docPath[type]}/${row.id}`)
      }
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  if (!ready) return null

  const paperProps = {
    type,
    number: null,
    title: title || null,
    issueDate,
    dueDate: isQuote ? null : endDate,
    validUntil: isQuote ? endDate : null,
    seller: sellerFromSettings(settings),
    billTo: client ?? null,
    lines: docLines,
    taxable,
    subtotal: t.subtotal,
    gst: t.gst,
    qst: t.qst,
    total: t.total,
    notes: notes || null,
    terms: terms || null,
    depositPct: isQuote && depositPct ? Number(depositPct) : null,
    legalFooter: isQuote ? legalFooter : true,
  }

  return (
    <form onSubmit={submit}>
      <PageHeader
        back={id ? `${docPath[type]}/${id}` : docPath[type]}
        title={id ? `Modifier le brouillon` : isQuote ? 'Nouveau devis' : 'Nouvelle facture'}
        description={id ? docLabel[type] : undefined}
        actions={
          <>
            <Button type="button" variant="ghost" render={<Link to={id ? `${docPath[type]}/${id}` : docPath[type]} />}>Annuler</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer le brouillon'}</Button>
          </>
        }
      />
      <ErrorText>{error}</ErrorText>

      <Tabs defaultValue="edit">
        <TabsList>
          <TabsTab value="edit">Contenu</TabsTab>
          <TabsTab value="preview">Aperçu</TabsTab>
        </TabsList>

        <TabsPanel value="edit" className="flex flex-col gap-6">
          {/* Client, projet, dates */}
          <Card className="grid gap-5 md:grid-cols-2">
            <Field label="Client *">
              <NativeSelect
                required
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value)
                  setProjectId('')
                }}
              >
                <option value="">Choisir un client…</option>
                {clients?.map((c) => (
                  <option key={c.id} value={c.id}>{c.company}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Projet *" hint={projectId === NEW_PROJECT ? 'Le projet sera créé à l’enregistrement.' : undefined}>
              <NativeSelect required disabled={!clientId} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">{clientId ? 'Choisir un projet…' : 'Choisis d’abord un client'}</option>
                {projects?.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
                <option value={NEW_PROJECT}>+ Nouveau projet…</option>
              </NativeSelect>
            </Field>
            {projectId === NEW_PROJECT && (
              <Field label="Nom du nouveau projet *" className="md:col-span-2">
                <Input required value={newProject} onChange={(e) => setNewProject(e.target.value)} placeholder="Ex. Refonte du site web" />
              </Field>
            )}
            <Field label="Titre interne (mandat)" hint="Pour t’y retrouver dans le portail ; n’apparaît pas sur le document." className="md:col-span-2">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Site internet : section Photographie" />
            </Field>
            <Field label="Date">
              <Input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
            </Field>
            <Field label={isQuote ? 'Valide jusqu’au' : 'Échéance'}>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </Field>
          </Card>

          {/* Sections et lignes */}
          {sections.map((sec, si) => (
            <Card key={sec.key} className="gap-0 p-0">
              {/* Titre de section (facultatif) */}
              <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-3">
                <Input
                  aria-label="Titre de section"
                  value={sec.title}
                  onChange={(e) => updateSection(sec.key, e.target.value)}
                  placeholder="Titre de section (facultatif)"
                  className="font-semibold"
                />
                <Actions onUp={() => moveSection(si, -1)} onDown={() => moveSection(si, 1)} onRemove={() => removeSection(sec.key)} label="la section" />
              </div>

              {/* En-têtes de colonnes */}
              <div className={cn('hidden gap-2 border-b px-4 py-2 text-xs text-muted-foreground lg:grid', cols)}>
                <div>Description</div>
                <div>Qté</div>
                <div>Unité</div>
                <div>Prix unit.</div>
                <div>Montant</div>
                <div title="Répartition interne, jamais visible par le client">Attribution</div>
                <div />
              </div>

              <div className="divide-y">
                {sec.lines.map((l, i) => (
                  <div key={l.key} className={cn('grid grid-cols-[3.25rem_3.75rem_minmax(0,1fr)] items-start gap-2 px-4 py-3', cols)}>
                    <div className="col-span-3 flex flex-col gap-1.5 lg:col-span-1">
                      <Input aria-label="Description" value={l.description} onChange={(e) => updateLine(sec.key, l.key, { description: e.target.value })} placeholder="Description" />
                      <Textarea
                        aria-label="Détails"
                        rows={l.details ? Math.min(8, l.details.split('\n').length + 1) : 1}
                        value={l.details}
                        onChange={(e) => updateLine(sec.key, l.key, { details: e.target.value })}
                        placeholder="Détails (facultatif) — une ligne par élément"
                        className="min-h-0 py-1.5 text-sm text-muted-foreground"
                      />
                    </div>
                    <Input aria-label="Quantité" inputMode="decimal" maxLength={5} value={l.quantity} onChange={(e) => updateLine(sec.key, l.key, { quantity: e.target.value })} className="px-2" />
                    <NativeSelect aria-label="Unité" value={l.unit || 'forfait'} onChange={(e) => updateLine(sec.key, l.key, { unit: e.target.value })} className="px-2 pr-5">
                      {units.map((u) => (
                        <option key={u.value} value={u.value}>{u.label}</option>
                      ))}
                      {l.unit && !units.some((u) => u.value === l.unit) && <option value={l.unit}>{l.unit}</option>}
                    </NativeSelect>
                    <Input aria-label="Prix unitaire ($)" inputMode="decimal" maxLength={9} value={l.price} onChange={(e) => updateLine(sec.key, l.key, { price: e.target.value })} placeholder="0" className="px-2" />
                    <div className="col-span-2 flex h-9 items-center text-sm tabular-nums lg:col-span-1">{formatMoney(Math.round(toQty(l.quantity) * toCents(l.price)))}</div>
                    <AttributionSelect value={l.julien_pct} onChange={(v) => updateLine(sec.key, l.key, { julien_pct: v })} />
                    <div className="col-span-3 flex h-9 items-center justify-end lg:col-span-1">
                      <Actions onUp={() => moveLine(sec.key, i, -1)} onDown={() => moveLine(sec.key, i, 1)} onRemove={() => removeLine(sec.key, l.key)} label="la ligne" />
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t px-4 py-3">
                <Button type="button" variant="outline" size="sm" onClick={() => addLine(sec.key)}>
                  <Plus /> Ligne
                </Button>
              </div>
            </Card>
          ))}
          <div>
            <Button type="button" variant="outline" onClick={() => setSections((ss) => [...ss, blankSection()])}>
              <Plus /> Section
            </Button>
          </div>

          {/* Totaux + options */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card className="gap-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Taxes (TPS + TVQ)</div>
                  <div className="text-xs text-muted-foreground">Décoche pour un client hors Québec / Canada, à confirmer avec le comptable.</div>
                </div>
                <Switch checked={taxable} onCheckedChange={setTaxable} />
              </div>
              {isQuote && (
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">Pied de page NEQ · TPS · TVQ</div>
                    <div className="text-xs text-muted-foreground">Toujours affiché sur les factures, facultatif sur un devis.</div>
                  </div>
                  <Switch checked={legalFooter} onCheckedChange={setLegalFooter} />
                </div>
              )}
              {isQuote && (
                <Field label="Acompte demandé à l’acceptation (%)">
                  <Input type="number" min={0} max={100} value={depositPct} onChange={(e) => setDepositPct(e.target.value)} className="w-28" />
                </Field>
              )}
              <div className="rounded-lg bg-muted/50 p-3 text-xs">
                <div className="mb-1 font-medium">Répartition interne (hors taxes)</div>
                <div className="flex justify-between"><span>Julien</span><span className="tabular-nums">{formatMoney(split.julien)}</span></div>
                <div className="flex justify-between"><span>Manon</span><span className="tabular-nums">{formatMoney(split.manon)}</span></div>
              </div>
            </Card>
            <Card className="gap-2 text-sm">
              <div className="flex justify-between"><span>Sous-total</span><span className="tabular-nums">{formatMoney(t.subtotal)}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>TPS (5 %)</span><span className="tabular-nums">{formatMoney(t.gst)}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>TVQ (9,975 %)</span><span className="tabular-nums">{formatMoney(t.qst)}</span></div>
              <div className="mt-2 flex justify-between border-t pt-3 text-lg font-semibold"><span>Total</span><span className="tabular-nums">{formatMoney(t.total)}</span></div>
            </Card>
          </div>

          <Card className="gap-5">
            <Field label="Notes (affichées sur le document)">
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Field label={isQuote ? 'Conditions de la proposition' : 'Conditions'}>
              <Textarea rows={isQuote ? 8 : 3} value={terms} onChange={(e) => setTerms(e.target.value)} />
            </Field>
          </Card>
        </TabsPanel>

        <TabsPanel value="preview">
          <div className="overflow-hidden rounded-xl border shadow-sm">
            <DocumentPaper {...paperProps} />
          </div>
        </TabsPanel>
      </Tabs>
    </form>
  )
}

function Actions({ onUp, onDown, onRemove, label }: { onUp: () => void; onDown: () => void; onRemove: () => void; label: string }) {
  return (
    <div className="flex h-9 shrink-0 items-center">
      <button type="button" onClick={onUp} className="rounded p-1 text-muted-foreground hover:bg-accent" aria-label={`Monter ${label}`}><ArrowUp className="size-3.5" /></button>
      <button type="button" onClick={onDown} className="rounded p-1 text-muted-foreground hover:bg-accent" aria-label={`Descendre ${label}`}><ArrowDown className="size-3.5" /></button>
      <button type="button" onClick={onRemove} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive" aria-label={`Supprimer ${label}`}><Trash2 className="size-3.5" /></button>
    </div>
  )
}
