import { Link } from 'react-router'
import { FolderKanban, Plus, UserRound, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/page'
import { useApi } from '@/lib/api'
import { formatMoney } from '@/lib/utils'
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

type DocsSummary = { unpaid_cents: number; overdue_cents: number; overdue_count: number; pending_quotes_cents: number; pending_quotes_count: number; paid_ytd_cents: number; drafts_count: number }

function Money({ to, label, cents, danger }: { to: string; label: string; cents?: number; danger?: boolean }) {
  return (
    <Link to={to}>
      <Card className="gap-2 transition-colors hover:bg-muted/40">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className={`text-2xl font-semibold tabular-nums ${danger ? 'text-destructive' : ''}`}>{cents === undefined ? '—' : formatMoney(cents)}</div>
      </Card>
    </Link>
  )
}

export function Dashboard({ user }: { user: SessionUser }) {
  const { data } = useApi<Stats>('/stats')
  const { data: docs } = useApi<DocsSummary>('/documents/summary')
  return (
    <>
      <PageHeader title={`Bonjour ${user.name}`} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Money to="/factures" label="Encaissé cette année" cents={docs?.paid_ytd_cents} />
        <Money to="/factures" label="À encaisser" cents={docs?.unpaid_cents} />
        <Money to="/factures" label={`En retard${docs?.overdue_count ? ` (${docs.overdue_count})` : ''}`} cents={docs?.overdue_cents} danger={!!docs?.overdue_cents} />
        <Money to="/devis" label={`Devis en attente${docs?.pending_quotes_count ? ` (${docs.pending_quotes_count})` : ''}`} cents={docs?.pending_quotes_cents} />
      </div>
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
        <Button variant="outline" render={<Link to="/devis/nouveau" />}><Plus /> Devis</Button>
        <Button variant="outline" render={<Link to="/factures/nouveau" />}><Plus /> Facture</Button>
        <Button variant="outline" render={<Link to="/clients?nouveau=1" />}><Plus /> Client</Button>
        <Button variant="outline" render={<Link to="/projets?nouveau=1" />}><Plus /> Projet</Button>
        <Button variant="outline" render={<Link to="/pigistes?nouveau=1" />}><Plus /> Pigiste</Button>
      </div>
    </>
  )
}
