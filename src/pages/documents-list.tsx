import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ChevronRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { EmptyState, ErrorText, PageHeader, SearchBox, useDebounced } from '@/components/page'
import { useApi } from '@/lib/api'
import { docPath, formatDate, statusInfo, type DocSummary, type DocType } from '@/lib/documents'
import { cn, formatMoney } from '@/lib/utils'

type Summary = {
  unpaid_cents: number
  overdue_cents: number
  overdue_count: number
  pending_quotes_cents: number
  pending_quotes_count: number
  paid_ytd_cents: number
}

const filters: Record<DocType, { value: string; label: string }[]> = {
  facture: [
    { value: '', label: 'Toutes' },
    { value: 'brouillon', label: 'Brouillons' },
    { value: 'impayees', label: 'Impayées' },
    { value: 'en_retard', label: 'En retard' },
    { value: 'payee', label: 'Payées' },
  ],
  devis: [
    { value: '', label: 'Tous' },
    { value: 'brouillon', label: 'Brouillons' },
    { value: 'en_attente', label: 'En attente' },
    { value: 'accepte', label: 'Acceptés' },
    { value: 'refuse', label: 'Refusés' },
  ],
}

export function StatusBadge({ doc }: { doc: Pick<DocSummary, 'type' | 'status' | 'due_date'> }) {
  const s = statusInfo(doc)
  return <Badge variant={s.tone}>{s.label}</Badge>
}

/** Tableau de devis ou de factures, réutilisé dans la fiche client et le projet. */
export function DocumentsTable({ docs, showClient = true }: { docs: DocSummary[]; showClient?: boolean }) {
  const navigate = useNavigate()
  const isInvoice = docs[0]?.type === 'facture'
  return (
    <div className="overflow-hidden rounded-xl border">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 font-medium">Statut</th>
            <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Date</th>
            <th className="px-4 py-2.5 font-medium">Numéro</th>
            {showClient && <th className="hidden px-4 py-2.5 font-medium md:table-cell">Client</th>}
            <th className="px-4 py-2.5 text-right font-medium">Total</th>
            {isInvoice && <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">Solde dû</th>}
            <th className="w-8" />
          </tr>
        </thead>
        <tbody className="divide-y">
          {docs.map((d) => (
            <tr key={d.id} onClick={() => navigate(`${docPath[d.type]}/${d.id}`)} className="cursor-pointer hover:bg-muted/40">
              <td className="px-4 py-3"><StatusBadge doc={d} /></td>
              <td className="hidden px-4 py-3 whitespace-nowrap text-muted-foreground sm:table-cell">{formatDate(d.issue_date, 'short') || '—'}</td>
              <td className="px-4 py-3">
                <Link to={`${docPath[d.type]}/${d.id}`} onClick={(e) => e.stopPropagation()} className="font-medium whitespace-nowrap">
                  {d.number ?? 'Brouillon'}
                </Link>
                {d.title && <div className="max-w-64 truncate text-muted-foreground">{d.title}</div>}
              </td>
              {showClient && <td className="hidden px-4 py-3 md:table-cell">{d.client_company}</td>}
              <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{formatMoney(d.total_cents)}</td>
              {isInvoice && (
                <td className="hidden px-4 py-3 text-right whitespace-nowrap tabular-nums sm:table-cell">
                  {d.status === 'brouillon' || d.status === 'annulee' ? '—' : formatMoney(d.balance_cents)}
                </td>
              )}
              <td className="pr-3 text-muted-foreground"><ChevronRight className="size-4" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'danger' }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn('mt-1 text-xl font-semibold tabular-nums', tone === 'danger' && 'text-destructive')}>{value}</div>
    </div>
  )
}

export function DocumentsList({ type }: { type: DocType }) {
  const [params] = useSearchParams()
  const [status, setStatus] = useState(params.get('statut') ?? '')
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data, error, loading } = useApi<DocSummary[]>(`/documents?type=${type}&status=${status}&q=${encodeURIComponent(dq)}`)
  const { data: sum } = useApi<Summary>('/documents/summary')
  const isInvoice = type === 'facture'

  return (
    <>
      <PageHeader
        title={isInvoice ? 'Factures' : 'Devis'}
        actions={
          <Button render={<Link to={`${docPath[type]}/nouveau`} />}>
            <Plus /> {isInvoice ? 'Nouvelle facture' : 'Nouveau devis'}
          </Button>
        }
      />
      {sum && (
        <Card className="mb-6 grid gap-4 sm:grid-cols-3">
          {isInvoice ? (
            <>
              <Stat label="Total impayé" value={formatMoney(sum.unpaid_cents)} />
              <Stat label={`En retard${sum.overdue_count ? ` (${sum.overdue_count})` : ''}`} value={formatMoney(sum.overdue_cents)} tone={sum.overdue_cents ? 'danger' : undefined} />
              <Stat label="Encaissé cette année" value={formatMoney(sum.paid_ytd_cents)} />
            </>
          ) : (
            <>
              <Stat label={`En attente de réponse (${sum.pending_quotes_count})`} value={formatMoney(sum.pending_quotes_cents)} />
            </>
          )}
        </Card>
      )}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchBox value={q} onChange={setQ} placeholder="Numéro, client, mandat…" />
        <div className="flex flex-wrap gap-1">
          {filters[type].map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setStatus(f.value)}
              className={cn('rounded-full border px-3 py-1 text-sm transition-colors', status === f.value ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      {data && data.length === 0 && !loading && (
        <EmptyState>{status || dq ? 'Rien ne correspond.' : isInvoice ? 'Aucune facture pour le moment.' : 'Aucun devis pour le moment.'}</EmptyState>
      )}
      {data && data.length > 0 && <DocumentsTable docs={data} />}
    </>
  )
}
