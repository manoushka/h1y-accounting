import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { EmptyState, ErrorText, Field, InfoRow, PageHeader, SearchBox, useDebounced } from '@/components/page'
import { useApi } from '@/lib/api'
import { confirmDelete, pick, useResourceForm } from '@/lib/form'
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
}

export function CollaboratorsList() {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data, error, loading } = useApi<Collaborator[]>(`/collaborators?q=${encodeURIComponent(dq)}`)

  return (
    <>
      <PageHeader
        title="Pigistes"
        description="Les collaborateurs qui facturent H1Y."
        actions={
          <Button render={<Link to="/pigistes/nouveau" />}>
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
        <div className="divide-y rounded-xl border">
          {data.map((c) => (
            <Link key={c.id} to={`/pigistes/${c.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-muted/50">
              <div className="min-w-0">
                <div className="truncate font-medium">{c.name}</div>
                <div className="truncate text-sm text-muted-foreground">{[c.specialty, c.email].filter(Boolean).join(' · ') || '—'}</div>
              </div>
              {!c.active && <Badge variant="muted">Inactif</Badge>}
            </Link>
          ))}
        </div>
      )}
    </>
  )
}

export function CollaboratorDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: c, error } = useApi<Collaborator>(`/collaborators/${id}`)
  const [delError, setDelError] = useState<string | null>(null)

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
            <Button variant="outline" render={<Link to={`/pigistes/${id}/modifier`} />}>Modifier</Button>
            <Button variant="ghost" className="text-destructive" onClick={remove}>Supprimer</Button>
          </>
        }
      />
      <ErrorText>{delError}</ErrorText>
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
    </>
  )
}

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

export function CollaboratorForm() {
  const { id } = useParams()
  const { data } = useApi<Collaborator>(id ? `/collaborators/${id}` : null)
  const form = useResourceForm({ initial: emptyCollaborator, endpoint: '/collaborators', id, detailPath: (cid) => `/pigistes/${cid}` })
  const { setValues } = form

  useEffect(() => {
    if (data) setValues(pick(emptyCollaborator, data))
  }, [data, setValues])

  if (id && !data) return null

  return (
    <>
      <PageHeader back={id ? `/pigistes/${id}` : '/pigistes'} title={id ? 'Modifier le pigiste' : 'Nouveau pigiste'} />
      <form onSubmit={form.submit} className="flex max-w-2xl flex-col gap-5">
        <Field label="Nom (personne ou entreprise) *">
          <Input required autoFocus {...form.bind('name')} />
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

        <h2 className="pt-2 text-lg font-semibold">Pour le T4A</h2>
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
        <div className="flex gap-2">
          <Button type="submit" disabled={form.saving}>{form.saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
          <Button type="button" variant="ghost" render={<Link to={id ? `/pigistes/${id}` : '/pigistes'} />}>Annuler</Button>
        </div>
      </form>
    </>
  )
}
