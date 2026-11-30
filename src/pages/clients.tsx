import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, NativeSelect, Textarea } from '@/components/ui/input'
import { EmptyState, ErrorText, Field, InfoRow, PageHeader, SearchBox, useDebounced } from '@/components/page'
import { useApi } from '@/lib/api'
import { confirmDelete, pick, useResourceForm } from '@/lib/form'
import { languages, projectStatus, projectStatusTone } from '@/lib/labels'
import type { Project } from '@/pages/projects'

export type Client = {
  id: number
  company: string
  contact_name: string | null
  email: string | null
  phone: string | null
  billing_address: string | null
  language: 'fr' | 'en'
  notes: string | null
  project_count?: number
  active_project_count?: number
}

export function ClientsList() {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data, error, loading } = useApi<Client[]>(`/clients?q=${encodeURIComponent(dq)}`)

  return (
    <>
      <PageHeader
        title="Clients"
        actions={
          <Button render={<Link to="/clients/nouveau" />}>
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
        <div className="divide-y rounded-xl border">
          {data.map((c) => (
            <Link key={c.id} to={`/clients/${c.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-muted/50">
              <div className="min-w-0">
                <div className="truncate font-medium">{c.company}</div>
                <div className="truncate text-sm text-muted-foreground">
                  {[c.contact_name, c.email].filter(Boolean).join(' · ') || '—'}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
                {!!c.active_project_count && <Badge>{c.active_project_count} en cours</Badge>}
                <span className="hidden sm:inline">{c.project_count} projet{c.project_count === 1 ? '' : 's'}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}

export function ClientDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: client, error } = useApi<Client>(`/clients/${id}`)
  const { data: projects } = useApi<Project[]>(`/projects?client_id=${id}`)
  const [delError, setDelError] = useState<string | null>(null)

  if (error) return <ErrorText>{error}</ErrorText>
  if (!client) return null

  const remove = async () => {
    try {
      if (await confirmDelete(`/clients/${id}`, client.company)) navigate('/clients')
    } catch (e) {
      setDelError((e as Error).message)
    }
  }

  return (
    <>
      <PageHeader
        back="/clients"
        title={client.company}
        description={client.contact_name ?? undefined}
        actions={
          <>
            <Button variant="outline" render={<Link to={`/clients/${id}/modifier`} />}>Modifier</Button>
            <Button variant="ghost" className="text-destructive" onClick={remove}>Supprimer</Button>
          </>
        }
      />
      <ErrorText>{delError}</ErrorText>
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Projets</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {projects && projects.length === 0 && <p className="text-sm text-muted-foreground">Aucun projet pour ce client.</p>}
            {projects && projects.length > 0 && (
              <div className="divide-y rounded-lg border">
                {projects.map((p) => (
                  <Link key={p.id} to={`/projets/${p.id}`} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-muted/50">
                    <span className="truncate text-sm font-medium">{p.name}</span>
                    <Badge variant={projectStatusTone[p.status]}>{projectStatus[p.status]}</Badge>
                  </Link>
                ))}
              </div>
            )}
            <div>
              <Button variant="outline" size="sm" render={<Link to={`/projets/nouveau?client=${id}`} />}>
                <Plus /> Nouveau projet
              </Button>
            </div>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Coordonnées</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <InfoRow label="Contact">{client.contact_name}</InfoRow>
              <InfoRow label="Courriel">{client.email && <a className="underline" href={`mailto:${client.email}`}>{client.email}</a>}</InfoRow>
              <InfoRow label="Téléphone">{client.phone}</InfoRow>
              <InfoRow label="Adresse de facturation">{client.billing_address}</InfoRow>
              <InfoRow label="Langue">{languages[client.language]}</InfoRow>
              <InfoRow label="Notes">{client.notes}</InfoRow>
            </dl>
          </CardContent>
        </Card>
      </div>
    </>
  )
}

const emptyClient = {
  company: '',
  contact_name: '',
  email: '',
  phone: '',
  billing_address: '',
  language: 'fr',
  notes: '',
}

export function ClientForm() {
  const { id } = useParams()
  const { data } = useApi<Client>(id ? `/clients/${id}` : null)
  const form = useResourceForm({ initial: emptyClient, endpoint: '/clients', id, detailPath: (cid) => `/clients/${cid}` })
  const { setValues } = form

  useEffect(() => {
    if (data) setValues(pick(emptyClient, data))
  }, [data, setValues])

  if (id && !data) return null

  return (
    <>
      <PageHeader back={id ? `/clients/${id}` : '/clients'} title={id ? 'Modifier le client' : 'Nouveau client'} />
      <form onSubmit={form.submit} className="flex max-w-2xl flex-col gap-5">
        <Field label="Entreprise *">
          <Input required autoFocus {...form.bind('company')} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Personne contact">
            <Input {...form.bind('contact_name')} />
          </Field>
          <Field label="Langue des documents">
            <NativeSelect {...form.bind('language')}>
              <option value="fr">Français</option>
              <option value="en">Anglais</option>
            </NativeSelect>
          </Field>
          <Field label="Courriel">
            <Input type="email" {...form.bind('email')} />
          </Field>
          <Field label="Téléphone">
            <Input type="tel" {...form.bind('phone')} />
          </Field>
        </div>
        <Field label="Adresse de facturation">
          <Textarea rows={3} {...form.bind('billing_address')} />
        </Field>
        <Field label="Notes">
          <Textarea rows={3} {...form.bind('notes')} />
        </Field>
        <ErrorText>{form.error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" disabled={form.saving}>{form.saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
          <Button type="button" variant="ghost" render={<Link to={id ? `/clients/${id}` : '/clients'} />}>Annuler</Button>
        </div>
      </form>
    </>
  )
}
