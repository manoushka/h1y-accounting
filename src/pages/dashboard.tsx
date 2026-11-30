import { Link } from 'react-router'
import { FolderKanban, Plus, UserRound, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/page'
import { useApi } from '@/lib/api'
import type { SessionUser } from '@/components/layout'

type Stats = { clients: number; projects_active: number; projects_prospect: number; collaborators_active: number }

function Stat({ to, label, value, sub, icon: Icon }: { to: string; label: string; value?: number; sub?: string; icon: typeof Users }) {
  return (
    <Link to={to}>
      <Card className="gap-2 transition-colors hover:bg-muted/40">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          {label}
          <Icon className="size-4" />
        </div>
        <div className="text-3xl font-semibold tabular-nums">{value ?? '—'}</div>
        {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
      </Card>
    </Link>
  )
}

export function Dashboard({ user }: { user: SessionUser }) {
  const { data } = useApi<Stats>('/stats')
  return (
    <>
      <PageHeader title={`Bonjour ${user.name}`} description="Le tableau de bord financier arrivera avec les factures et les dépenses." />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat to="/clients" label="Clients" value={data?.clients} icon={Users} />
        <Stat
          to="/projets"
          label="Projets en cours"
          value={data?.projects_active}
          sub={data ? `${data.projects_prospect} prospect${data.projects_prospect === 1 ? '' : 's'}` : undefined}
          icon={FolderKanban}
        />
        <Stat to="/pigistes" label="Pigistes actifs" value={data?.collaborators_active} icon={UserRound} />
      </div>
      <div className="mt-8 flex flex-wrap gap-2">
        <Button variant="outline" render={<Link to="/clients?nouveau=1" />}><Plus /> Client</Button>
        <Button variant="outline" render={<Link to="/projets/nouveau" />}><Plus /> Projet</Button>
        <Button variant="outline" render={<Link to="/pigistes/nouveau" />}><Plus /> Pigiste</Button>
      </div>
    </>
  )
}
