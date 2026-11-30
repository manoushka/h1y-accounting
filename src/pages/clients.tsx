import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ChevronDown, ChevronRight, FileSignature, FileText, FolderKanban, Globe, Mail, Phone, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Input, NativeSelect, Textarea } from '@/components/ui/input'
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu'
import { Sheet } from '@/components/ui/sheet'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs'
import { EmptyState, ErrorText, Field, PageHeader, SearchBox, useDebounced } from '@/components/page'
import { api, useApi } from '@/lib/api'
import { confirmDelete } from '@/lib/form'
import { languages, projectStatus, projectStatusTone, provinces } from '@/lib/labels'
import { formatMoney, formatPhone, initials } from '@/lib/utils'
import type { Project } from '@/pages/projects'
import { DocumentsTable } from '@/pages/documents-list'
import type { DocSummary } from '@/lib/documents'

export type Client = {
  id: number
  company: string
  contact_name: string | null
  email: string | null
  phone: string | null
  website: string | null
  language: 'fr' | 'en'
  address_line1: string | null
  address_line2: string | null
  city: string | null
  province: string | null
  postal_code: string | null
  country: string | null
  notes: string | null
  code: string | null
  outstanding_cents: number
  project_count?: number
  paid_12m_cents?: number
  overdue_cents?: number
  last_sent?: string | null
}

function addressLines(c: Client) {
  const northAmerica = !c.country || c.country === 'Canada' || c.country === 'États-Unis'
  // Canada/É.-U. : « Montréal, QC H2T 1A8 » · Europe : « 75011 Paris »
  const cityLine = northAmerica
    ? [c.city, [c.province, c.postal_code].filter(Boolean).join(' ').replace(/ /g, '\u00a0')].filter(Boolean).join(', ')
    : [[c.postal_code, c.city].filter(Boolean).join(' '), c.province].filter(Boolean).join(', ')
  return [c.address_line1, c.address_line2, cityLine, c.country && c.country !== 'Canada' ? c.country : null].filter(Boolean) as string[]
}

/* ---------- Liste ---------- */

export function ClientsList() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data, error, loading } = useApi<Client[]>(`/clients?q=${encodeURIComponent(dq)}`)
  const creating = params.get('nouveau') === '1'
  const setCreating = (v: boolean) => setParams(v ? { nouveau: '1' } : {}, { replace: true })

  return (
    <>
      <PageHeader
        title="Clients"
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> Nouveau client
          </Button>
        }
      />
      <div className="mb-4">
        <SearchBox value={q} onChange={setQ} placeholder="Rechercher un client…" />
      </div>
      <ErrorText>{error}</ErrorText>
      {data && data.length === 0 && !loading && (
        <EmptyState>{dq ? 'Aucun client ne correspond.' : 'Aucun client pour le moment. Ajoute le premier !'}</EmptyState>
      )}
      {data && data.length > 0 && (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Nom</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Courriel</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Téléphone</th>
                <th className="px-4 py-2.5 text-right font-medium">Solde dû</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.map((c) => (
                <tr key={c.id} onClick={() => navigate(`/clients/${c.id}`)} className="cursor-pointer hover:bg-muted/40">
                  <td className="px-4 py-3">
                    <Link to={`/clients/${c.id}`} className="font-medium" onClick={(e) => e.stopPropagation()}>
                      {c.company}
                    </Link>
                    {c.contact_name && <div className="text-muted-foreground">{c.contact_name}</div>}
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">{c.email}</td>
                  <td className="hidden px-4 py-3 whitespace-nowrap lg:table-cell">{formatPhone(c.phone)}</td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {c.outstanding_cents > 0 ? formatMoney(c.outstanding_cents) : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="pr-3 text-muted-foreground">
                    <ChevronRight className="size-4" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ClientSheet open={creating} onOpenChange={setCreating} onSaved={(id) => navigate(`/clients/${id}`)} />
    </>
  )
}

/* ---------- Fiche ---------- */

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'danger' }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${tone === 'danger' ? 'text-destructive' : ''}`}>{value}</div>
    </div>
  )
}

const tabs = ['apercu', 'factures', 'devis', 'projets'] as const
type Tab = (typeof tabs)[number]

export function ClientDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data: client, error, reload } = useApi<Client>(`/clients/${id}`)
  const { data: projects } = useApi<Project[]>(`/projects?client_id=${id}`)
  const { data: invoices } = useApi<DocSummary[]>(`/documents?type=facture&client_id=${id}`)
  const { data: quotes } = useApi<DocSummary[]>(`/documents?type=devis&client_id=${id}`)
  const [editing, setEditing] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const tab: Tab = tabs.includes(params.get('onglet') as Tab) ? (params.get('onglet') as Tab) : 'apercu'

  if (error) return <ErrorText>{error}</ErrorText>
  if (!client) return null

  const remove = async () => {
    try {
      if (await confirmDelete(`/clients/${id}`, client.company)) navigate('/clients')
    } catch (e) {
      setActionError((e as Error).message)
    }
  }

  const unpaid = (invoices ?? []).filter((d) => d.status === 'envoyee' || d.status === 'partiellement_payee')
  const openQuotes = (quotes ?? []).filter((d) => d.status === 'brouillon' || d.status === 'envoye' || (d.status === 'accepte'))
  const last = client.last_sent ? (JSON.parse(client.last_sent) as { number: string; type: string; date: string }) : null
  const address = addressLines(client)

  return (
    <>
      <PageHeader
        back="/clients"
        title={
          <span className="flex items-center gap-3">
            {client.company}
            {client.code && <Badge variant="outline" className="font-mono">{client.code}</Badge>}
          </span>
        }
        actions={
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>Modifier</Button>
            <Menu>
              <MenuTrigger render={<Button variant="outline" />}>
                Plus <ChevronDown />
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem onClick={() => navigate(`/devis/nouveau?client=${id}`)}><FileSignature /> Nouveau devis</MenuItem>
                <MenuItem onClick={() => navigate(`/factures/nouveau?client=${id}`)}><FileText /> Nouvelle facture</MenuItem>
                <MenuItem onClick={() => navigate(`/projets/nouveau?client=${id}`)}><FolderKanban /> Nouveau projet</MenuItem>
                <MenuSeparator />
                <MenuItem onClick={remove} className="text-destructive [&_svg]:text-destructive"><Trash2 /> Supprimer le client</MenuItem>
              </MenuContent>
            </Menu>
          </>
        }
      />
      <ErrorText>{actionError}</ErrorText>

      <Tabs value={tab} onValueChange={(v) => setParams(v === 'apercu' ? {} : { onglet: String(v) }, { replace: true })}>
        <TabsList>
          <TabsTab value="apercu">Aperçu</TabsTab>
          <TabsTab value="factures">Factures{invoices?.length ? ` (${invoices.length})` : ''}</TabsTab>
          <TabsTab value="devis">Devis{quotes?.length ? ` (${quotes.length})` : ''}</TabsTab>
          <TabsTab value="projets">Projets{projects?.length ? ` (${projects.length})` : ''}</TabsTab>
        </TabsList>

        <TabsPanel value="apercu">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[18rem_1fr]">
            <Card className="h-fit gap-5">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold">
                  {initials(client.contact_name || client.company)}
                </span>
                <div className="min-w-0">
                  <div className="text-xs text-muted-foreground">Contact principal</div>
                  <div className="truncate font-medium">{client.contact_name || '—'}</div>
                </div>
              </div>
              <div className="flex flex-col gap-2 text-sm">
                {client.email && (
                  <a href={`mailto:${client.email}`} className="flex items-center gap-2 hover:underline">
                    <Mail className="size-4 text-muted-foreground" /> <span className="truncate">{client.email}</span>
                  </a>
                )}
                {client.phone && (
                  <a href={`tel:${client.phone.replace(/\D/g, '')}`} className="flex items-center gap-2 hover:underline">
                    <Phone className="size-4 text-muted-foreground" /> {formatPhone(client.phone)}
                  </a>
                )}
                {client.website && (
                  <a href={client.website.startsWith('http') ? client.website : `https://${client.website}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:underline">
                    <Globe className="size-4 text-muted-foreground" /> <span className="truncate">{client.website.replace(/^https?:\/\//, '')}</span>
                  </a>
                )}
              </div>
              <div className="border-t pt-4 text-sm">
                <div className="mb-1 text-xs text-muted-foreground">Adresse de facturation</div>
                {address.length ? address.map((l) => <div key={l}>{l}</div>) : <div className="text-muted-foreground">—</div>}
              </div>
              <div className="border-t pt-4 text-sm">
                <div className="mb-1 text-xs text-muted-foreground">Langue des documents</div>
                {languages[client.language]}
              </div>
              {client.notes && (
                <div className="border-t pt-4 text-sm">
                  <div className="mb-1 text-xs text-muted-foreground">Notes</div>
                  <div className="whitespace-pre-line">{client.notes}</div>
                </div>
              )}
            </Card>

            <div className="flex min-w-0 flex-col gap-6">
              <Card className="grid gap-4 sm:grid-cols-3">
                <Stat label="Payé (12 derniers mois)" value={formatMoney(client.paid_12m_cents ?? 0)} />
                <Stat label="Total impayé" value={formatMoney(client.outstanding_cents)} />
                <Stat
                  label="Dernier envoi"
                  value={
                    last ? (
                      <Link to={`/${last.type === 'devis' ? 'devis' : 'factures'}/${(last as { id?: number }).id}`} className="text-base hover:underline">{last.number}</Link>
                    ) : (
                      <span className="text-base text-muted-foreground">—</span>
                    )
                  }
                />
              </Card>
              <Card>
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">Factures impayées</h2>
                  <Button variant="outline" size="sm" render={<Link to={`/factures/nouveau?client=${id}`} />}><Plus /> Facture</Button>
                </div>
                {unpaid.length ? <DocumentsTable docs={unpaid} showClient={false} /> : <EmptyState>Aucune facture impayée.</EmptyState>}
              </Card>
              <Card>
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">Devis</h2>
                  <Button variant="outline" size="sm" render={<Link to={`/devis/nouveau?client=${id}`} />}><Plus /> Devis</Button>
                </div>
                {openQuotes.length ? <DocumentsTable docs={openQuotes} showClient={false} /> : <EmptyState>Aucun devis en cours.</EmptyState>}
              </Card>
            </div>
          </div>
        </TabsPanel>

        <TabsPanel value="factures">
          <Card className="mb-6 grid gap-4 sm:grid-cols-3">
            <Stat label="Total impayé" value={formatMoney(client.outstanding_cents)} />
            <Stat label="En retard" value={formatMoney(client.overdue_cents ?? 0)} tone={client.overdue_cents ? 'danger' : undefined} />
            <Stat label="Payé (12 derniers mois)" value={formatMoney(client.paid_12m_cents ?? 0)} />
          </Card>
          <div className="mb-4 flex justify-end">
            <Button variant="outline" size="sm" render={<Link to={`/factures/nouveau?client=${id}`} />}><Plus /> Nouvelle facture</Button>
          </div>
          {invoices?.length ? <DocumentsTable docs={invoices} showClient={false} /> : <EmptyState>Aucune facture pour ce client.</EmptyState>}
        </TabsPanel>

        <TabsPanel value="devis">
          <div className="mb-4 flex justify-end">
            <Button variant="outline" size="sm" render={<Link to={`/devis/nouveau?client=${id}`} />}><Plus /> Nouveau devis</Button>
          </div>
          {quotes?.length ? <DocumentsTable docs={quotes} showClient={false} /> : <EmptyState>Aucun devis pour ce client.</EmptyState>}
        </TabsPanel>

        <TabsPanel value="projets">
          <div className="mb-4 flex justify-end">
            <Button variant="outline" size="sm" render={<Link to={`/projets/nouveau?client=${id}`} />}>
              <Plus /> Nouveau projet
            </Button>
          </div>
          {projects && projects.length === 0 && <EmptyState>Aucun projet pour ce client.</EmptyState>}
          {projects && projects.length > 0 && (
            <div className="divide-y rounded-xl border">
              {projects.map((p) => (
                <Link key={p.id} to={`/projets/${p.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{p.name}</div>
                    {p.owner_name && <div className="text-sm text-muted-foreground">{p.owner_name}</div>}
                  </div>
                  <Badge variant={projectStatusTone[p.status]}>{projectStatus[p.status]}</Badge>
                </Link>
              ))}
            </div>
          )}
        </TabsPanel>
      </Tabs>

      <ClientSheet open={editing} onOpenChange={setEditing} client={client} onSaved={() => reload()} />
    </>
  )
}

/* ---------- Panneau création / modification ---------- */

const emptyClient = {
  company: '',
  code: '',
  contact_name: '',
  email: '',
  phone: '',
  website: '',
  language: 'fr',
  address_line1: '',
  address_line2: '',
  city: '',
  province: 'QC',
  postal_code: '',
  country: 'Canada',
  notes: '',
}
type ClientValues = typeof emptyClient

const OTHER = '__autre__'
const countries = ['Canada', 'France', 'États-Unis', 'Belgique', 'Suisse', 'Royaume-Uni', 'Allemagne', 'Espagne', 'Italie', 'Pays-Bas', 'Mexique']

export function ClientSheet({
  open,
  onOpenChange,
  client,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  client?: Client
  onSaved: (id: number) => void
}) {
  const [values, setValues] = useState<ClientValues>(emptyClient)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [otherCountry, setOtherCountry] = useState(false)
  const countryChoice = otherCountry || (values.country && !countries.includes(values.country)) ? OTHER : values.country || 'Canada'
  const isCanada = countryChoice === 'Canada'

  useEffect(() => {
    if (!open) return
    setOtherCountry(false)
    setError(null)
    setSaving(false)
    if (client) {
      const v = { ...emptyClient }
      for (const k of Object.keys(v) as (keyof ClientValues)[]) v[k] = (client[k] as string | null) ?? ''
      setValues(v)
    } else setValues(emptyClient)
  }, [open, client])

  const bind = (key: keyof ClientValues) => ({
    value: values[key],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })),
  })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      if (client) {
        await api(`/clients/${client.id}`, { method: 'PATCH', body: values })
        onOpenChange(false)
        onSaved(client.id)
      } else {
        const row = await api<{ id: number }>('/clients', { method: 'POST', body: values })
        onOpenChange(false)
        onSaved(row.id)
      }
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={client ? 'Modifier le client' : 'Nouveau client'}
      footer={
        <>
          <Button type="submit" form="client-form" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Annuler</Button>
        </>
      }
    >
      <form id="client-form" onSubmit={submit} className="flex flex-col gap-5">
        <div className="grid gap-5 sm:grid-cols-[1fr_7rem]">
          <Field label="Client *" hint="Nom de l'entreprise ou de la personne.">
            <Input required autoFocus={!client} {...bind('company')} />
          </Field>
          <Field label="Code" hint="Fin des numéros (F-2027-001-ROM).">
            <Input maxLength={4} placeholder="Auto" className="font-mono uppercase" {...bind('code')} />
          </Field>
        </div>

        <h3 className="pt-2 text-sm font-semibold">Contact principal</h3>
        <Field label="Nom complet">
          <Input {...bind('contact_name')} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Courriel">
            <Input type="email" {...bind('email')} />
          </Field>
          <Field label="Téléphone">
            <Input type="tel" {...bind('phone')} />
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Site web">
            <Input placeholder="romeoetfils.com" {...bind('website')} />
          </Field>
          <Field label="Langue des documents">
            <NativeSelect {...bind('language')}>
              {Object.entries(languages).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </NativeSelect>
          </Field>
        </div>

        <h3 className="pt-2 text-sm font-semibold">Adresse de facturation</h3>
        <Field label="Pays">
          <NativeSelect
            value={countryChoice}
            onChange={(e) => {
              const c = e.target.value
              setOtherCountry(c === OTHER)
              setValues((v) => ({
                ...v,
                country: c === OTHER ? '' : c,
                // La province n'a de sens qu'au Canada : on la vide en changeant de pays.
                province: c === 'Canada' ? (v.province in provinces ? v.province : 'QC') : v.province in provinces ? '' : v.province,
              }))
            }}
          >
            {countries.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
            <option value={OTHER}>Autre pays…</option>
          </NativeSelect>
        </Field>
        {countryChoice === OTHER && (
          <Field label="Nom du pays">
            <Input required {...bind('country')} />
          </Field>
        )}
        <Field label="Adresse">
          <Input placeholder="Numéro, rue" {...bind('address_line1')} />
        </Field>
        <Field label="Adresse (suite)">
          <Input placeholder="Bureau, app. (facultatif)" {...bind('address_line2')} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Ville">
            <Input {...bind('city')} />
          </Field>
          <Field label="Code postal">
            <Input {...bind('postal_code')} />
          </Field>
          {isCanada ? (
            <Field label="Province">
              <NativeSelect {...bind('province')}>
                {Object.entries(provinces).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </NativeSelect>
            </Field>
          ) : (
            <Field label={values.country === 'États-Unis' ? 'État' : 'Région (facultatif)'}>
              <Input {...bind('province')} />
            </Field>
          )}
        </div>

        <Field label="Notes">
          <Textarea rows={3} {...bind('notes')} />
        </Field>
        <ErrorText>{error}</ErrorText>
      </form>
    </Sheet>
  )
}
