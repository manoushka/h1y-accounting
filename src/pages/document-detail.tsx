import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  Check,
  ChevronDown,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Mail,
  Pencil,
  Printer,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, NativeSelect } from '@/components/ui/input'
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu'
import { Sheet } from '@/components/ui/sheet'
import { ErrorText, Field, PageHeader } from '@/components/page'
import { DocumentPaper, paperFromDoc, sellerFromSettings } from '@/components/document-paper'
import { StatusBadge } from '@/pages/documents-list'
import { api, useApi } from '@/lib/api'
import { attributionLabel, attributionOptions, docLabel, docPath, formatDate, paymentMethods, type DocFull } from '@/lib/documents'
import { cn, formatMoney } from '@/lib/utils'

function Step({ icon: Icon, title, done, children, action }: { icon: typeof Send; title: string; done?: boolean; children: ReactNode; action?: ReactNode }) {
  return (
    <Card className="flex-row gap-4">
      <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full border', done ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'text-muted-foreground')}>
        {done ? <Check className="size-4" /> : <Icon className="size-4" />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{title}</h2>
          {action}
        </div>
        <div className="text-sm">{children}</div>
      </div>
    </Card>
  )
}

const todayIso = () => new Date().toISOString().slice(0, 10)

export function DocumentDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: doc, error, reload } = useApi<DocFull>(`/documents/${id}`)
  const { data: settings } = useApi<Record<string, string | null>>('/settings')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [sentOn, setSentOn] = useState(todayIso())
  const [payment, setPayment] = useState<{ paid_on: string; amount: string; method: string; note: string } | null>(null)
  const [partialOpen, setPartialOpen] = useState(false)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [depositPct, setDepositPct] = useState('')

  if (error) return <ErrorText>{error}</ErrorText>
  if (!doc) return null

  const isQuote = doc.type === 'devis'
  const isDraft = doc.status === 'brouillon'
  const publicUrl = doc.public_token ? `${window.location.origin}/d/${doc.public_token}` : null

  const run = async (fn: () => Promise<unknown>, after?: (r: unknown) => void) => {
    setBusy(true)
    setActionError(null)
    try {
      const r = await fn()
      if (after) after(r)
      else reload()
    } catch (e) {
      setActionError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const copyLink = async () => {
    if (!publicUrl) return
    await navigator.clipboard.writeText(publicUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const mailto = () => {
    const to = doc.client?.email ?? ''
    const name = doc.client?.contact_name?.split(' ')[0]
    const subject = `${docLabel[doc.type]} ${doc.number} — ${settings?.studio_name ?? 'Studio H1Y'}`
    const body = `Bonjour${name ? ` ${name}` : ''},\n\nVoici ${isQuote ? 'notre devis' : 'notre facture'} ${doc.number}${doc.title ? ` pour « ${doc.title} »` : ''} :\n${publicUrl}\n\n${isQuote ? 'Tu peux l’accepter directement depuis ce lien.' : `Montant : ${formatMoney(doc.total_cents)}, payable d’ici le ${formatDate(doc.due_date)}.`}\n\nMerci !`
    return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  }

  const invoice = (mode: string, extra: Record<string, unknown> = {}) =>
    run(
      () => api<{ id: number }>(`/documents/${doc.id}/invoice`, { method: 'POST', body: { mode, ...extra } }),
      (r) => navigate(`/factures/${(r as { id: number }).id}/modifier`),
    )

  const deposit = Number(depositPct || doc.deposit_pct || 40)
  const balance = doc.total_cents - doc.paid_cents
  const paper = paperFromDoc(doc, { seller: sellerFromSettings(settings), billTo: doc.client })

  return (
    <>
      <PageHeader
        back={docPath[doc.type]}
        title={`${docLabel[doc.type]} ${doc.number ?? '— brouillon'}`}
        description={doc.title ?? undefined}
        actions={
          <>
            <Button variant="outline" render={<a href={`/documents/${doc.id}/imprimer`} target="_blank" rel="noreferrer" />}>
              <Printer /> PDF
            </Button>
            <Menu>
              <MenuTrigger render={<Button variant="outline" />}>
                Plus <ChevronDown />
              </MenuTrigger>
              <MenuContent align="end">
                {isDraft && <MenuItem onClick={() => navigate(`${docPath[doc.type]}/${doc.id}/modifier`)}><Pencil /> Modifier</MenuItem>}
                <MenuItem
                  onClick={() =>
                    run(
                      () => api<{ id: number }>(`/documents/${doc.id}/duplicate`, { method: 'POST' }),
                      (r) => navigate(`${docPath[doc.type]}/${(r as { id: number }).id}/modifier`),
                    )
                  }
                >
                  <Copy /> Dupliquer
                </MenuItem>
                {isQuote && doc.status === 'envoye' && (
                  <>
                    <MenuItem onClick={() => run(() => api(`/documents/${doc.id}/status`, { method: 'POST', body: { status: 'refuse' } }))}><X /> Marquer refusé</MenuItem>
                    <MenuItem onClick={() => run(() => api(`/documents/${doc.id}/status`, { method: 'POST', body: { status: 'expire' } }))}><X /> Marquer expiré</MenuItem>
                  </>
                )}
                {isQuote && ['refuse', 'expire', 'accepte'].includes(doc.status) && (
                  <MenuItem onClick={() => run(() => api(`/documents/${doc.id}/status`, { method: 'POST', body: { status: 'envoye' } }))}>Remettre en attente</MenuItem>
                )}
                {(isDraft || (!isQuote && doc.status === 'envoyee')) && <MenuSeparator />}
                {isDraft && (
                  <MenuItem
                    className="text-destructive [&_svg]:text-destructive"
                    onClick={() => {
                      if (window.confirm('Supprimer ce brouillon ?')) run(() => api(`/documents/${doc.id}`, { method: 'DELETE' }), () => navigate(docPath[doc.type]))
                    }}
                  >
                    <Trash2 /> Supprimer le brouillon
                  </MenuItem>
                )}
                {!isQuote && doc.status === 'envoyee' && (
                  <MenuItem
                    className="text-destructive [&_svg]:text-destructive"
                    onClick={() => {
                      if (window.confirm('Annuler cette facture ? Son numéro reste réservé.')) run(() => api(`/documents/${doc.id}/status`, { method: 'POST', body: { status: 'annulee' } }))
                    }}
                  >
                    <X /> Annuler la facture
                  </MenuItem>
                )}
              </MenuContent>
            </Menu>
          </>
        }
      />
      <ErrorText>{actionError}</ErrorText>

      {/* Résumé */}
      <div className="mb-6 flex flex-wrap items-end gap-x-10 gap-y-4">
        <div>
          <div className="text-xs text-muted-foreground">Statut</div>
          <div className="mt-1"><StatusBadge doc={doc} /></div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Client</div>
          <Link to={`/clients/${doc.client_id}`} className="mt-1 block font-medium hover:underline">{doc.client_company}</Link>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Projet</div>
          <Link to={`/projets/${doc.project_id}`} className="mt-1 block hover:underline">{doc.project_name}</Link>
        </div>
        <div className="ml-auto text-right">
          <div className="text-xs text-muted-foreground">{isQuote ? 'Total' : 'Montant dû'}</div>
          <div className="text-2xl font-semibold tabular-nums">{formatMoney(isQuote || isDraft ? doc.total_cents : balance)}</div>
        </div>
        {!isQuote && (
          <div className="text-right">
            <div className="text-xs text-muted-foreground">Échéance</div>
            <div className="mt-1">{formatDate(doc.due_date) || '—'}</div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* 1. Créer */}
          <Step
            icon={FileText}
            title="Créer"
            done={!isDraft}
            action={isDraft && <Button variant="outline" size="sm" render={<Link to={`${docPath[doc.type]}/${doc.id}/modifier`} />}><Pencil /> Modifier</Button>}
          >
            <span className="text-muted-foreground">Créé le {formatDate(doc.created_at)}</span>
            {doc.source_quote && (
              <span className="text-muted-foreground">
                {' '}· depuis le devis <Link to={`/devis/${doc.source_quote.id}`} className="underline">{doc.source_quote.number}</Link>
              </span>
            )}
          </Step>

          {/* 2. Envoyer */}
          <Step icon={Send} title="Envoyer" done={!isDraft}>
            {isDraft ? (
              <div className="flex flex-col gap-3">
                <p className="text-muted-foreground">
                  L’envoi attribue le numéro, fige le document et crée un lien privé pour le client. Tu l’envoies ensuite par courriel.
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="Date d’envoi">
                    <Input type="date" value={sentOn} onChange={(e) => setSentOn(e.target.value)} className="w-40" />
                  </Field>
                  <Button disabled={busy} onClick={() => run(() => api(`/documents/${doc.id}/send`, { method: 'POST', body: { sent_on: sentOn } }))}>
                    <Send /> Marquer comme envoyé
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <span className="text-muted-foreground">Envoyé le {formatDate(doc.sent_at)}</span>
                {publicUrl && (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={copyLink}>{copied ? <Check /> : <Copy />} {copied ? 'Lien copié' : 'Copier le lien client'}</Button>
                    <Button variant="outline" size="sm" render={<a href={mailto()} />}><Mail /> Écrire au client</Button>
                    <Button variant="ghost" size="sm" render={<a href={publicUrl} target="_blank" rel="noreferrer" />}><ExternalLink /> Voir la page client</Button>
                  </div>
                )}
              </div>
            )}
          </Step>

          {/* 3a. Devis : réponse + facturation */}
          {isQuote && !isDraft && (
            <Step icon={Check} title="Réponse du client" done={doc.status === 'accepte'}>
              {doc.status === 'envoye' && (
                <div className="flex flex-col gap-3">
                  <span className="text-muted-foreground">En attente. Le client peut accepter depuis son lien, ou tu peux le marquer toi-même.</span>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => run(() => api(`/documents/${doc.id}/status`, { method: 'POST', body: { status: 'accepte' } }))}><Check /> Marquer accepté</Button>
                    <Button size="sm" variant="ghost" onClick={() => run(() => api(`/documents/${doc.id}/status`, { method: 'POST', body: { status: 'refuse' } }))}>Refusé</Button>
                  </div>
                </div>
              )}
              {doc.status === 'accepte' && (
                <div className="flex flex-col gap-4">
                  <span className="text-muted-foreground">Accepté par <strong className="text-foreground">{doc.accepted_name}</strong> le {formatDate(doc.accepted_at)}.</span>
                  <div className="grid gap-2 rounded-lg bg-muted/50 p-3 sm:grid-cols-3">
                    <div><div className="text-xs text-muted-foreground">Devisé (avant taxes)</div><div className="font-medium tabular-nums">{formatMoney(doc.subtotal_cents)}</div></div>
                    <div><div className="text-xs text-muted-foreground">Déjà facturé</div><div className="font-medium tabular-nums">{formatMoney(doc.invoiced_subtotal_cents)}</div></div>
                    <div><div className="text-xs text-muted-foreground">Reste à facturer</div><div className="font-medium tabular-nums">{formatMoney(doc.remaining_subtotal_cents)}</div></div>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    {doc.invoiced_subtotal_cents === 0 && (
                      <>
                        <Field label="Acompte (%)">
                          <Input type="number" min={1} max={100} value={depositPct || String(doc.deposit_pct ?? 40)} onChange={(e) => setDepositPct(e.target.value)} className="w-24" />
                        </Field>
                        <Button size="sm" disabled={busy} onClick={() => invoice('acompte', { pct: deposit })}>Facturer l’acompte</Button>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => invoice('totalite')}>Facturer la totalité</Button>
                      </>
                    )}
                    {doc.invoiced_subtotal_cents > 0 && doc.remaining_subtotal_cents > 0 && (
                      <Button size="sm" disabled={busy} onClick={() => invoice('solde')}>Facturer le solde</Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => { setPicked(new Set()); setPartialOpen(true) }}>Facture partielle…</Button>
                  </div>
                  {doc.invoices.length > 0 && (
                    <div className="divide-y rounded-lg border">
                      {doc.invoices.map((inv) => (
                        <Link key={inv.id} to={`/factures/${inv.id}`} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-muted/40">
                          <span className="font-medium">{inv.number ?? 'Brouillon'}</span>
                          <span className="flex items-center gap-3">
                            <span className="tabular-nums">{formatMoney(inv.total_cents)}</span>
                            <StatusBadge doc={inv} />
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {(doc.status === 'refuse' || doc.status === 'expire') && <span className="text-muted-foreground">{doc.status === 'refuse' ? 'Refusé.' : 'Expiré.'}</span>}
            </Step>
          )}

          {/* 3b. Facture : paiements */}
          {!isQuote && !isDraft && doc.status !== 'annulee' && (
            <Step
              icon={CreditCard}
              title="Paiements"
              done={doc.status === 'payee'}
              action={
                balance > 0 &&
                !payment && (
                  <Button size="sm" onClick={() => setPayment({ paid_on: todayIso(), amount: (balance / 100).toFixed(2).replace('.', ','), method: 'interac', note: '' })}>
                    Enregistrer un paiement
                  </Button>
                )
              }
            >
              <div className="flex flex-col gap-3">
                <div>
                  <span className="text-muted-foreground">Montant dû : </span>
                  <strong className="tabular-nums">{formatMoney(balance)}</strong>
                  {doc.status === 'payee' && <span className="text-muted-foreground"> — payée en totalité</span>}
                </div>
                {payment && (
                  <form
                    className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const cents = Math.round(Number(payment.amount.replace(/\s/g, '').replace(',', '.')) * 100)
                      run(() => api(`/documents/${doc.id}/payments`, { method: 'POST', body: { paid_on: payment.paid_on, amount_cents: cents, method: payment.method, note: payment.note } }), () => {
                        setPayment(null)
                        reload()
                      })
                    }}
                  >
                    <Field label="Date">
                      <Input type="date" value={payment.paid_on} onChange={(e) => setPayment({ ...payment, paid_on: e.target.value })} />
                    </Field>
                    <Field label="Montant ($)">
                      <Input inputMode="decimal" value={payment.amount} onChange={(e) => setPayment({ ...payment, amount: e.target.value })} />
                    </Field>
                    <Field label="Méthode">
                      <NativeSelect value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value })}>
                        {Object.entries(paymentMethods).map(([v, l]) => (
                          <option key={v} value={v}>{l}</option>
                        ))}
                      </NativeSelect>
                    </Field>
                    <Field label="Note">
                      <Input value={payment.note} onChange={(e) => setPayment({ ...payment, note: e.target.value })} />
                    </Field>
                    <div className="flex gap-2 sm:col-span-2">
                      <Button type="submit" size="sm" disabled={busy}>Enregistrer</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setPayment(null)}>Annuler</Button>
                    </div>
                  </form>
                )}
                {doc.payments.length > 0 && (
                  <div className="divide-y rounded-lg border">
                    {doc.payments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <div>
                          <div>{formatDate(p.paid_on)} · {paymentMethods[p.method as keyof typeof paymentMethods] ?? p.method}</div>
                          {p.note && <div className="text-xs text-muted-foreground">{p.note}</div>}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium tabular-nums">{formatMoney(p.amount_cents)}</span>
                          <button
                            type="button"
                            aria-label="Retirer ce paiement"
                            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
                            onClick={() => {
                              if (window.confirm('Retirer ce paiement ?')) run(() => api(`/documents/${doc.id}/payments/${p.id}`, { method: 'DELETE' }))
                            }}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Step>
          )}
        </div>

        {/* Répartition interne */}
        <Card className="h-fit gap-4">
          <div>
            <h2 className="font-semibold">Répartition interne</h2>
            <p className="text-xs text-muted-foreground">Jamais visible par le client. Modifiable à tout moment.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-3 text-sm">
            <div><div className="text-xs text-muted-foreground">Julien</div><div className="font-medium tabular-nums">{formatMoney(doc.split.julien_cents)}</div></div>
            <div><div className="text-xs text-muted-foreground">Manon</div><div className="font-medium tabular-nums">{formatMoney(doc.split.manon_cents)}</div></div>
            {doc.split.freelance_cents > 0 && (
              <p className="col-span-2 text-xs text-muted-foreground">
                Net, après {formatMoney(doc.split.freelance_cents)} de pigistes
                {' '}({[...new Set(doc.freelance.map((f) => f.collaborator_name).filter(Boolean))].join(', ')}).
              </p>
            )}
          </div>
          <div className="flex flex-col divide-y">
            {doc.lines.filter((l) => l.kind === 'item').map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate">{l.description}</div>
                  <div className="text-xs text-muted-foreground tabular-nums">{formatMoney(l.amount_cents)}</div>
                </div>
                <NativeSelect
                  aria-label={`Attribution de ${l.description}`}
                  value={attributionOptions.some((o) => o.value === l.julien_pct) ? String(l.julien_pct) : 'x'}
                  onChange={(e) => run(() => api(`/documents/${doc.id}/attribution`, { method: 'PATCH', body: { lines: [{ id: l.id, julien_pct: Number(e.target.value) }] } }))}
                  className="h-8 w-36 shrink-0 text-xs md:text-xs"
                >
                  {!attributionOptions.some((o) => o.value === l.julien_pct) && <option value="x">{attributionLabel(l.julien_pct)}</option>}
                  {attributionOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </NativeSelect>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Aperçu du document */}
      <div className="mt-8 overflow-hidden rounded-xl border shadow-sm">
        <DocumentPaper {...paper} />
      </div>

      {/* Facture partielle : choix des lignes */}
      <Sheet
        open={partialOpen}
        onOpenChange={setPartialOpen}
        title="Facture partielle"
        description="Choisis les lignes du devis à facturer."
        footer={
          <>
            <Button disabled={!picked.size || busy} onClick={() => invoice('partielle', { line_ids: [...picked] })}>Créer la facture</Button>
            <Button variant="ghost" onClick={() => setPartialOpen(false)}>Annuler</Button>
          </>
        }
      >
        <div className="flex flex-col divide-y">
          {doc.lines.map((l) =>
            l.kind === 'section' ? (
              <div key={l.id} className="pt-4 pb-1 text-sm font-semibold">{l.description}</div>
            ) : (
              <label key={l.id} className="flex cursor-pointer items-center gap-3 py-2.5 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={picked.has(l.id)}
                  onChange={(e) => {
                    const next = new Set(picked)
                    if (e.target.checked) next.add(l.id)
                    else next.delete(l.id)
                    setPicked(next)
                  }}
                />
                <span className="flex-1">{l.description}</span>
                <span className="tabular-nums">{formatMoney(l.amount_cents)}</span>
              </label>
            ),
          )}
        </div>
      </Sheet>
    </>
  )
}
