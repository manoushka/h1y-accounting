import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ChevronDown, ExternalLink, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, NativeSelect } from '@/components/ui/input'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { Sheet } from '@/components/ui/sheet'
import { EmptyState, ErrorText, Field, InfoRow, PageHeader, SearchBox, useDebounced } from '@/components/page'
import { useApi } from '@/lib/api'
import { confirmDelete, useSheetForm } from '@/lib/form'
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
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const creating = params.get('nouveau') === '1'
  const setCreating = (v: boolean) => setParams(v ? { nouveau: '1' } : {}, { replace: true })
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const dq = useDebounced(q)
  const { data, error, loading } = useApi<Project[]>(`/projects?q=${encodeURIComponent(dq)}&status=${status}`)

  return (
    <>
      <PageHeader
        title="Projets"
        actions={
          <Button onClick={() => setCreating(true)}>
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
      <ProjectSheet
        open={creating}
        onOpenChange={setCreating}
        clientId={params.get('client') ?? undefined}
        onSaved={(id) => navigate(`/projets/${id}`)}
      />
    </>
  )
}

export function ProjectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data: p, error, reload } = useApi<Project>(`/projects/${id}`)
  const { data: docs } = useApi<DocSummary[]>(`/documents?project_id=${id}`)
  const [delError, setDelError] = useState<string | null>(null)
  const editing = params.get('modifier') === '1'
  const setEditing = (v: boolean) => setParams(v ? { modifier: '1' } : {}, { replace: true })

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
            <Button variant="outline" onClick={() => setEditing(true)}>Modifier</Button>
            <Menu>
              <MenuTrigger render={<Button variant="outline" />}>
                Plus <ChevronDown />
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem onClick={remove} className="text-destructive [&_svg]:text-destructive"><Trash2 /> Supprimer le projet</MenuItem>
              </MenuContent>
            </Menu>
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
      <ProjectSheet open={editing} onOpenChange={setEditing} project={p} onSaved={() => reload()} />
    </>
  )
}

/* ---------- Panneau création / modification ---------- */

const emptyProject = {
  client_id: '' as string | number,
  name: '',
  owner_id: '' as string | number,
  status: 'en_cours',
  notion_url: '',
}

export function ProjectSheet({
  open,
  onOpenChange,
  project,
  clientId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  project?: Project
  clientId?: string | number
  onSaved: (id: number) => void
}) {
  const { data: clients } = useApi<Client[]>(open ? '/clients' : null)
  const { data: users } = useApi<User[]>(open ? '/users' : null)
  const form = useSheetForm({
    open,
    initial: { ...emptyProject, client_id: clientId ?? '' },
    row: project,
    endpoint: '/projects',
    onClose: () => onOpenChange(false),
    onSaved,
  })

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={project ? 'Modifier le projet' : 'Nouveau projet'}
      footer={
        <>
          <Button type="submit" form="project-form" disabled={form.saving}>{form.saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Annuler</Button>
        </>
      }
    >
      <form id="project-form" onSubmit={form.submit} className="flex flex-col gap-5">
        <Field label="Nom du projet *">
          <Input required autoFocus={!project} {...form.bind('name')} />
        </Field>
        <Field label="Client *" hint={clients?.length === 0 ? "Crée d'abord un client." : undefined}>
          <NativeSelect required {...form.bind('client_id')}>
            <option value="">Choisir un client…</option>
            {clients?.map((c) => (
              <option key={c.id} value={c.id}>{c.company}</option>
            ))}
          </NativeSelect>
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
      </form>
    </Sheet>
  )
}
