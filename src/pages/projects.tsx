import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ExternalLink, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, NativeSelect } from '@/components/ui/input'
import { EmptyState, ErrorText, Field, InfoRow, PageHeader, SearchBox, useDebounced } from '@/components/page'
import { useApi } from '@/lib/api'
import { confirmDelete, pick, useResourceForm } from '@/lib/form'
import { projectStatus, projectStatusTone } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { Client } from '@/pages/clients'
import { DocumentsTable } from '@/pages/documents-list'
import type { DocSummary } from '@/lib/documents'

export type Project = {
  id: number
  client_id: number
  client_company: string
  name: string
  owner_id: number | null
  owner_name: string | null
  status: keyof typeof projectStatus
  notion_url: string | null
}

type User = { id: number; code: string; name: string }

const filters = [
  { value: '', label: 'Tous' },
  { value: 'en_cours', label: 'En cours' },
  { value: 'prospect', label: 'Prospects' },
  { value: 'livre', label: 'Livrés' },
  { value: 'perdu', label: 'Perdus' },
]

export function ProjectsList() {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const dq = useDebounced(q)
  const { data, error, loading } = useApi<Project[]>(`/projects?q=${encodeURIComponent(dq)}&status=${status}`)

  return (
    <>
      <PageHeader
        title="Projets"
        actions={
          <Button render={<Link to="/projets/nouveau" />}>
            <Plus /> Nouveau projet
          </Button>
        }
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchBox value={q} onChange={setQ} placeholder="Rechercher un projet ou un client…" />
        <div className="flex flex-wrap gap-1">
          {filters.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setStatus(f.value)}
              className={cn(
                'rounded-full border px-3 py-1 text-sm transition-colors',
                status === f.value ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      {data && data.length === 0 && !loading && (
        <EmptyState>{dq || status ? 'Aucun projet ne correspond.' : 'Aucun projet pour le moment.'}</EmptyState>
      )}
      {data && data.length > 0 && (
        <div className="divide-y rounded-xl border">
          {data.map((p) => (
            <Link key={p.id} to={`/projets/${p.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-muted/50">
              <div className="min-w-0">
                <div className="truncate font-medium">{p.name}</div>
                <div className="truncate text-sm text-muted-foreground">
                  {p.client_company}
                  {p.owner_name && ` · ${p.owner_name}`}
                </div>
              </div>
              <Badge variant={projectStatusTone[p.status]}>{projectStatus[p.status]}</Badge>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}

export function ProjectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: p, error } = useApi<Project>(`/projects/${id}`)
  const { data: docs } = useApi<DocSummary[]>(`/documents?project_id=${id}`)
  const [delError, setDelError] = useState<string | null>(null)

  if (error) return <ErrorText>{error}</ErrorText>
  if (!p) return null

  const remove = async () => {
    try {
      if (await confirmDelete(`/projects/${id}`, `le projet « ${p.name} »`)) navigate('/projets')
    } catch (e) {
      setDelError((e as Error).message)
    }
  }

  return (
    <>
      <PageHeader
        back="/projets"
        title={p.name}
        description={
          <Link to={`/clients/${p.client_id}`} className="hover:underline">
            {p.client_company}
          </Link>
        }
        actions={
          <>
            <Button variant="outline" render={<Link to={`/projets/${id}/modifier`} />}>Modifier</Button>
            <Button variant="ghost" className="text-destructive" onClick={remove}>Supprimer</Button>
          </>
        }
      />
      <ErrorText>{delError}</ErrorText>
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Devis et factures</CardTitle>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" render={<Link to={`/devis/nouveau?client=${p.client_id}&projet=${id}`} />}><Plus /> Devis</Button>
              <Button variant="outline" size="sm" render={<Link to={`/factures/nouveau?client=${p.client_id}&projet=${id}`} />}><Plus /> Facture</Button>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {docs && docs.filter((d) => d.type === 'devis').length > 0 && <DocumentsTable docs={docs.filter((d) => d.type === 'devis')} showClient={false} />}
            {docs && docs.filter((d) => d.type === 'facture').length > 0 && <DocumentsTable docs={docs.filter((d) => d.type === 'facture')} showClient={false} />}
            {docs && docs.length === 0 && <EmptyState>Aucun devis ni facture pour ce projet.</EmptyState>}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Infos</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <InfoRow label="Statut">
                <Badge variant={projectStatusTone[p.status]}>{projectStatus[p.status]}</Badge>
              </InfoRow>
              <InfoRow label="Responsable">{p.owner_name}</InfoRow>
              <InfoRow label="Page Notion">
                {p.notion_url && (
                  <a href={p.notion_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">
                    Ouvrir <ExternalLink className="size-3" />
                  </a>
                )}
              </InfoRow>
            </dl>
          </CardContent>
        </Card>
      </div>
    </>
  )
}

const emptyProject = {
  client_id: '' as string | number,
  name: '',
  owner_id: '' as string | number,
  status: 'en_cours',
  notion_url: '',
}

export function ProjectForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { data } = useApi<Project>(id ? `/projects/${id}` : null)
  const { data: clients } = useApi<Client[]>('/clients')
  const { data: users } = useApi<User[]>('/users')
  const form = useResourceForm({
    initial: { ...emptyProject, client_id: (params.get('client') ?? '') as string | number },
    endpoint: '/projects',
    id,
    detailPath: (pid) => `/projets/${pid}`,
  })
  const { setValues } = form

  useEffect(() => {
    if (data) setValues(pick(emptyProject, data))
  }, [data, setValues])

  if (id && !data) return null

  return (
    <>
      <PageHeader back={id ? `/projets/${id}` : '/projets'} title={id ? 'Modifier le projet' : 'Nouveau projet'} />
      <form onSubmit={form.submit} className="flex max-w-2xl flex-col gap-5">
        <Field label="Client *" hint={clients?.length === 0 ? "Crée d'abord un client." : undefined}>
          <NativeSelect required {...form.bind('client_id')}>
            <option value="">Choisir un client…</option>
            {clients?.map((c) => (
              <option key={c.id} value={c.id}>{c.company}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Nom du projet *">
          <Input required {...form.bind('name')} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Statut">
            <NativeSelect {...form.bind('status')}>
              {Object.entries(projectStatus).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Responsable">
            <NativeSelect {...form.bind('owner_id')}>
              <option value="">—</option>
              {users?.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field label="Lien de la page Notion">
          <Input type="url" placeholder="https://www.notion.so/…" {...form.bind('notion_url')} />
        </Field>
        <ErrorText>{form.error}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" disabled={form.saving}>{form.saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
          <Button type="button" variant="ghost" render={<Link to={id ? `/projets/${id}` : '/projets'} />}>Annuler</Button>
        </div>
      </form>
    </>
  )
}
