import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { Sheet } from '@/components/ui/sheet'
import { EmptyState, ErrorText, Field, InfoRow, PageHeader, SearchBox, useDebounced } from '@/components/page'
import { useApi } from '@/lib/api'
import { confirmDelete, useSheetForm } from '@/lib/form'
import { cn, formatMoney, formatPhone } from '@/lib/utils'
import { CollaboratorInvoices } from '@/pages/expenses'
import { collaboratorKind } from '@/lib/labels'

export type Collaborator = {
  id: number
  name: string
  kind: keyof typeof collaboratorKind
  specialty: string | null
  usual_rate: string | null
  email: string | null
  phone: string | null
  postal_address: string | null
  business_number: string | null
  gst_number: string | null
  qst_number: string | null
  active: number
  notes: string | null
  due_cents?: number
  paid_year_cents?: number
}

export function CollaboratorsList() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const creating = params.get('nouveau') === '1'
  const setCreating = (v: boolean) => setParams(v ? { nouveau: '1' } : {}, { replace: true })
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data, error, loading } = useApi<Collaborator[]>(`/collaborators?q=${encodeURIComponent(dq)}`)

  return (
    <>
      <PageHeader
        title="Pigistes"
        description="Les collaborateurs qui facturent H1Y."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> Nouveau pigiste
          </Button>
        }
      />
      <div className="mb-4">
        <SearchBox value={q} onChange={setQ} placeholder="Rechercher un pigiste…" />
      </div>
      <ErrorText>{error}</ErrorText>
      {data && data.length === 0 && !loading && (
        <EmptyState>{dq ? 'Aucun pigiste ne correspond.' : 'Aucun pigiste pour le moment.'}</EmptyState>
      )}
      {data && data.length > 0 && (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Nom</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Courriel</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Téléphone</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Spécialité</th>
                <th className="px-4 py-2.5 text-right font-medium">À payer</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => navigate(`/pigistes/${c.id}`)}
                  className={cn('cursor-pointer hover:bg-muted/40', !c.active && 'text-muted-foreground')}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Link to={`/pigistes/${c.id}`} className="font-medium" onClick={(e) => e.stopPropagation()}>
                        {c.name}
                      </Link>
                      {!c.active && <Badge variant="muted">Inactif</Badge>}
                    </div>
                    <div className="text-muted-foreground">{collaboratorKind[c.kind]}</div>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">{c.email}</td>
                  <td className="hidden px-4 py-3 whitespace-nowrap lg:table-cell">{formatPhone(c.phone)}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">{c.specialty || <span className="text-muted-foreground">—</span>}</td>
                  <td className={cn('px-4 py-3 text-right tabular-nums whitespace-nowrap', c.due_cents ? 'font-medium text-amber-700' : 'text-muted-foreground')}>
                    {c.due_cents ? formatMoney(c.due_cents) : '—'}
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
      <CollaboratorSheet open={creating} onOpenChange={setCreating} onSaved={(id) => navigate(`/pigistes/${id}`)} />
    </>
  )
}

export function CollaboratorDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data: c, error, reload } = useApi<Collaborator>(`/collaborators/${id}`)
  const [delError, setDelError] = useState<string | null>(null)
  const editing = params.get('modifier') === '1'
  const setEditing = (v: boolean) => setParams(v ? { modifier: '1' } : {}, { replace: true })

  if (error) return <ErrorText>{error}</ErrorText>
  if (!c) return null

  const remove = async () => {
    try {
      if (await confirmDelete(`/collaborators/${id}`, c.name)) navigate('/pigistes')
    } catch (e) {
      setDelError((e as Error).message)
    }
  }

  return (
    <>
      <PageHeader
        back="/pigistes"
        title={c.name}
        description={[c.specialty, collaboratorKind[c.kind]].filter(Boolean).join(' · ')}
        actions={
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>Modifier</Button>
            <Menu>
              <MenuTrigger render={<Button variant="outline" />}>
                Plus <ChevronDown />
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem onClick={remove} className="text-destructive [&_svg]:text-destructive"><Trash2 /> Supprimer le pigiste</MenuItem>
              </MenuContent>
            </Menu>
          </>
        }
      />
      <ErrorText>{delError}</ErrorText>
      <div className="mb-6">
        <CollaboratorInvoices collaboratorId={c.id} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Coordonnées</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <InfoRow label="Statut">{c.active ? 'Actif' : 'Inactif'}</InfoRow>
              <InfoRow label="Courriel">{c.email && <a className="underline" href={`mailto:${c.email}`}>{c.email}</a>}</InfoRow>
              <InfoRow label="Téléphone">{c.phone}</InfoRow>
              <InfoRow label="Taux habituel">{c.usual_rate}</InfoRow>
              <InfoRow label="Notes">{c.notes}</InfoRow>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Pour le T4A</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <InfoRow label="Adresse postale">{c.postal_address}</InfoRow>
              <InfoRow label="N° d'entreprise (NE)">{c.business_number}</InfoRow>
              <InfoRow label="N° TPS">{c.gst_number}</InfoRow>
              <InfoRow label="N° TVQ">{c.qst_number}</InfoRow>
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">Le NAS n'est jamais enregistré dans le portail.</p>
          </CardContent>
        </Card>
      </div>
      <CollaboratorSheet open={editing} onOpenChange={setEditing} collaborator={c} onSaved={() => reload()} />
    </>
  )
}

/* ---------- Panneau création / modification ---------- */

const emptyCollaborator = {
  name: '',
  kind: 'autonome',
  specialty: '',
  usual_rate: '',
  email: '',
  phone: '',
  postal_address: '',
  business_number: '',
  gst_number: '',
  qst_number: '',
  active: 1 as number | boolean,
  notes: '',
}

export function CollaboratorSheet({
  open,
  onOpenChange,
  collaborator,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  collaborator?: Collaborator
  onSaved: (id: number) => void
}) {
  const form = useSheetForm({
    open,
    initial: emptyCollaborator,
    row: collaborator,
    endpoint: '/collaborators',
    onClose: () => onOpenChange(false),
    onSaved,
  })

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={collaborator ? 'Modifier le pigiste' : 'Nouveau pigiste'}
      footer={
        <>
          <Button type="submit" form="collaborator-form" disabled={form.saving}>{form.saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Annuler</Button>
        </>
      }
    >
      <form id="collaborator-form" onSubmit={form.submit} className="flex flex-col gap-5">
        <Field label="Nom (personne ou entreprise) *">
          <Input required autoFocus={!collaborator} {...form.bind('name')} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Type">
            <NativeSelect {...form.bind('kind')}>
              {Object.entries(collaboratorKind).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Spécialité">
            <Input placeholder="Développement, motion, photo…" {...form.bind('specialty')} />
          </Field>
        </div>

        <h3 className="pt-2 text-sm font-semibold">Coordonnées</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Courriel">
            <Input type="email" {...form.bind('email')} />
          </Field>
          <Field label="Téléphone">
            <Input type="tel" {...form.bind('phone')} />
          </Field>
          <Field label="Taux habituel" hint="Pour info seulement, ex. 85 $/h.">
            <Input {...form.bind('usual_rate')} />
          </Field>
          <div className="flex items-center gap-3 sm:pt-7">
            <Switch checked={!!Number(form.values.active)} onCheckedChange={(v) => form.set('active', v ? 1 : 0)} />
            <Label>Actif</Label>
          </div>
        </div>

        <h3 className="pt-2 text-sm font-semibold">Pour le T4A</h3>
        <Field label="Adresse postale" hint="Nécessaire pour produire le feuillet T4A. Le NAS n'est jamais enregistré ici.">
          <Textarea rows={3} {...form.bind('postal_address')} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="N° d'entreprise (NE)">
            <Input {...form.bind('business_number')} />
          </Field>
          <Field label="N° TPS">
            <Input {...form.bind('gst_number')} />
          </Field>
          <Field label="N° TVQ">
            <Input {...form.bind('qst_number')} />
          </Field>
        </div>
        <Field label="Notes">
          <Textarea rows={3} {...form.bind('notes')} />
        </Field>
        <ErrorText>{form.error}</ErrorText>
      </form>
    </Sheet>
  )
}
