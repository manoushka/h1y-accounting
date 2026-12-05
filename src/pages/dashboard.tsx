import { useState } from 'react'
import { Link } from 'react-router'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Sheet } from '@/components/ui/sheet'
import { NewButton, type SessionUser } from '@/components/layout'
import { useApi } from '@/lib/api'
import { cn, formatMoney } from '@/lib/utils'

/* ------------------------------------------------------------------ */
/* Tableau de bord : vue d'ensemble. Le détail est dans les sections. */
/* ------------------------------------------------------------------ */

type Month = { key: string; label: string; current: boolean; future: boolean; in_cents: number; out_cents: number; in_forecast_cents: number; out_forecast_cents: number }
type Todo = { severity: 'retard' | 'bientot' | 'a_prevoir'; title: string; detail: string; amount_cents?: number; to: string }
type Partner = { user_id: number; code: string; name: string; revenue_cents: number; balance_cents: number }
type Dashboard = {
  year: number
  totals: { gains_cents: number; spent_cents: number; net_cents: number; margin_pct: number | null; upcoming_cents: number; upcoming_count: number }
  months: Month[]
  todos: Todo[]
  partners: Partner[]
  set_aside: {
    taxes_cents: number
    tax_periods: { label: string; deadline: string; amount_cents: number; ended: boolean }[]
    income_tax_cents: number
    income_tax_rate: number
    total_cents: number
  }
}

const MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const dateFr = (d: string) => `${Number(d.slice(8, 10)) === 1 ? '1er' : Number(d.slice(8, 10))} ${MOIS_LONG[Number(d.slice(5, 7)) - 1]}`
const pctFr = (n: number) => `${String(n).replace('.', ',')} %`

/** Couleurs : encaissé = texte principal, dépenses = gris chaud (comme les anneaux des comptes associés). */
const IN = 'text-foreground'
const OUT = 'text-stone-400'

/* ---------- Graphique ---------- */

/** Arrondit le maximum à une valeur ronde (1, 2, 2,5 ou 5 × 10^n), pour les repères. */
function niceMax(v: number) {
  if (v <= 0) return 100000
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p
  return 10 * p
}
const short = (cents: number) => {
  const d = cents / 100
  return d >= 1000 ? `${String(+(d / 1000).toFixed(1)).replace('.', ',')} k` : `${Math.round(d)}`
}

/** Barre empilée : réel en plein, prévu hachuré au-dessus. */
function Bar({ actual, forecast, max, color }: { actual: number; forecast: number; max: number; color: string }) {
  const h = (c: number) => `${(c / max) * 100}%`
  return (
    <div className={cn('flex h-full w-2.5 flex-col justify-end gap-px sm:w-3.5', color)}>
      {forecast > 0 && (
        <div
          className="min-h-1 rounded-[3px] border border-current"
          style={{ height: h(forecast), backgroundImage: 'repeating-linear-gradient(-45deg, currentColor 0 1px, transparent 1px 4px)' }}
        />
      )}
      {actual > 0 && <div className="min-h-0.5 rounded-[3px] bg-current" style={{ height: h(actual) }} />}
      {!actual && !forecast && <div className="h-0.5 rounded-full bg-current opacity-25" />}
    </div>
  )
}

function Chart({ months }: { months: Month[] }) {
  const max = niceMax(Math.max(...months.map((m) => Math.max(m.in_cents + m.in_forecast_cents, m.out_cents + m.out_forecast_cents))))
  const cols = (list: Month[], className?: string) =>
    list.map((m) => (
      <div
        key={m.key}
        className={cn('relative flex flex-1 items-end justify-center gap-0.5 sm:gap-1', className)}
        title={`${m.label} — encaissé ${formatMoney(m.in_cents)}${m.in_forecast_cents ? ` (+ ${formatMoney(m.in_forecast_cents)} prévu)` : ''} · dépenses ${formatMoney(m.out_cents)}${m.out_forecast_cents ? ` (+ ${formatMoney(m.out_forecast_cents)} prévu)` : ''}`}
      >
        {m.current && <div className="absolute inset-0 -z-10 bg-muted/60" />}
        <Bar actual={m.in_cents} forecast={m.in_forecast_cents} max={max} color={IN} />
        <Bar actual={m.out_cents} forecast={m.out_forecast_cents} max={max} color={OUT} />
      </div>
    ))
  const labels = (list: Month[], compact = false) =>
    list.map((m) => (
      <div key={m.key} className={cn('flex-1 truncate text-center text-xs', m.current ? 'font-medium text-foreground' : 'text-muted-foreground')}>
        {compact ? m.label.split(' ')[0] : m.label}
      </div>
    ))
  // Sur téléphone : les 6 derniers mois + le mois prochain.
  const recent = months.slice(-7)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3">
        <div className="flex h-44 w-8 shrink-0 flex-col justify-between text-right text-xs text-muted-foreground">
          <span className="-translate-y-1/2">{short(max)}</span>
          <span>{short(max / 2)}</span>
          <span className="translate-y-1/2">0</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="relative isolate flex h-44 border-b">
            <div className="pointer-events-none absolute inset-x-0 top-0 border-t" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t" />
            <div className="hidden flex-1 sm:flex">{cols(months)}</div>
            <div className="flex flex-1 sm:hidden">{cols(recent)}</div>
          </div>
          <div className="hidden sm:flex">{labels(months)}</div>
          <div className="flex sm:hidden">{labels(recent, true)}</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-11 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[2px] bg-foreground" /> Encaissé</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[2px] bg-stone-400" /> Dépenses et pigistes</span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px] border border-muted-foreground" style={{ backgroundImage: 'repeating-linear-gradient(-45deg, currentColor 0 1px, transparent 1px 3px)' }} /> Prévu
        </span>
      </div>
    </div>
  )
}

/* ---------- Blocs ---------- */

function Figure({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn('text-sm tabular-nums', strong ? 'font-semibold' : 'font-medium')}>{value}</span>
    </div>
  )
}

function GainsCard({ d }: { d: Dashboard }) {
  const t = d.totals
  return (
    <Card className="gap-6 lg:col-span-2">
      <div className="flex flex-col gap-4 sm:flex-row sm:justify-between">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-muted-foreground">Gains encaissés en {d.year}, avant taxes</span>
          <span className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{formatMoney(t.gains_cents)}</span>
          {t.upcoming_cents > 0 && (
            <Link to="/factures?statut=impayees" className="text-sm sm:hidden">
              <span className="font-medium">+ {formatMoney(t.upcoming_cents)} à venir</span>
              <span className="text-xs text-muted-foreground"> · {t.upcoming_count} facture{t.upcoming_count > 1 ? 's' : ''} en attente</span>
            </Link>
          )}
          <div className="mt-2 flex gap-6 sm:gap-8">
            <Figure label="Dépenses et pigistes" value={formatMoney(t.spent_cents)} />
            <Figure label="Résultat net" value={formatMoney(t.net_cents)} strong />
            <Figure label="Marge" value={t.margin_pct === null ? '—' : `${t.margin_pct} %`} />
          </div>
        </div>
        {t.upcoming_cents > 0 && (
          <Link to="/factures?statut=impayees" className="hidden flex-col items-end gap-0.5 text-right sm:flex">
            <span className="text-sm font-medium text-muted-foreground">À venir</span>
            <span className="text-xl font-semibold tabular-nums">+ {formatMoney(t.upcoming_cents)}</span>
            <span className="text-xs text-muted-foreground">{t.upcoming_count} facture{t.upcoming_count > 1 ? 's' : ''} en attente</span>
          </Link>
        )}
      </div>
      <Chart months={d.months} />
    </Card>
  )
}

const dot = { retard: 'bg-destructive', bientot: 'bg-amber-500', a_prevoir: 'bg-stone-400' } as const

function TodoRow({ t, onNavigate }: { t: Todo; onNavigate?: () => void }) {
  return (
    <Link to={t.to} onClick={onNavigate} className="group flex items-start gap-3 border-t py-3 first:border-t-0">
      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', dot[t.severity])} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium group-hover:underline">{t.title}</span>
        <span className="text-xs text-muted-foreground">{t.detail}</span>
      </span>
      {t.amount_cents !== undefined && <span className="text-sm font-medium tabular-nums">{formatMoney(t.amount_cents)}</span>}
      <ChevronRight className="mt-0.5 hidden size-4 shrink-0 text-muted-foreground sm:block" />
    </Link>
  )
}

function TodoCard({ todos }: { todos: Todo[] }) {
  const [all, setAll] = useState(false)
  return (
    <Card className="order-first gap-0 pb-3 lg:order-none">
      <div className="flex items-center gap-2 pb-3">
        <span className="font-semibold">À faire</span>
        {todos.length > 0 && <span className="rounded-full bg-muted px-2 text-xs font-medium">{todos.length}</span>}
      </div>
      {todos.length === 0 && <p className="border-t py-3 text-sm text-muted-foreground">Rien d’urgent. Tout est à jour.</p>}
      <div className="flex flex-col border-t">
        {todos.slice(0, 4).map((t, i) => <TodoRow key={i} t={t} />)}
      </div>
      {todos.length > 4 && (
        <Button variant="outline" className="mt-3 w-full" onClick={() => setAll(true)}>
          Tout voir ({todos.length})
        </Button>
      )}
      <Sheet open={all} onOpenChange={setAll} title="À faire" description="Du plus urgent au moins urgent.">
        <div className="flex flex-col">
          {todos.map((t, i) => <TodoRow key={i} t={t} onNavigate={() => setAll(false)} />)}
        </div>
      </Sheet>
    </Card>
  )
}

function PartnersCard({ partners, year }: { partners: Partner[]; year: number }) {
  const total = partners.reduce((s, p) => s + Math.max(0, p.revenue_cents), 0)
  const colors = ['bg-foreground', 'bg-stone-400']
  return (
    <Card className="gap-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-muted-foreground">Julien et Manon · {year}</span>
        <Link to="/comptes-associes" className="text-xs font-medium text-muted-foreground hover:text-foreground">Comptes associés →</Link>
      </div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {total > 0
          ? partners.map((p, i) => <div key={p.user_id} className={colors[i % 2]} style={{ width: `${(Math.max(0, p.revenue_cents) / total) * 100}%` }} />)
          : <div className="flex-1 bg-muted" />}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-6">
        {partners.map((p, i) => (
          <div key={p.user_id} className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className={cn('size-2.5 rounded-full', colors[i % 2])} />
              <span className="font-medium">{p.name}</span>
              {total > 0 && <span className="text-xs text-muted-foreground">{Math.round((Math.max(0, p.revenue_cents) / total) * 100)} %</span>}
            </div>
            <div className="flex justify-between text-sm"><span className="text-muted-foreground">Gains encaissés</span><span className="tabular-nums">{formatMoney(p.revenue_cents)}</span></div>
            <div className="flex justify-between text-sm"><span className="text-muted-foreground">Solde</span><span className="font-semibold tabular-nums">{formatMoney(p.balance_cents)}</span></div>
          </div>
        ))}
      </div>
    </Card>
  )
}

function SetAsideCard({ s }: { s: Dashboard['set_aside'] }) {
  const periods = s.tax_periods
  const taxDetail = periods.length === 0
    ? 'Toutes les périodes sont déclarées'
    : periods.length === 1
      ? `${periods[0].label.charAt(0).toUpperCase()}${periods[0].label.slice(1)} · d’ici le ${dateFr(periods[0].deadline)}`
      : `${periods.length} périodes non déclarées`
  return (
    <Card className="gap-4">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium text-muted-foreground">À garder de côté</span>
        <span className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">≈ {formatMoney(s.total_cents)}</span>
      </div>
      <div className="flex flex-col gap-2.5">
        <Link to="/rapports?rapport=taxes" className="flex items-center justify-between gap-4">
          <span className="flex flex-col gap-0.5"><span className="text-sm">TPS et TVQ à remettre</span><span className="text-xs text-muted-foreground">{taxDetail}</span></span>
          <span className="text-sm font-medium tabular-nums">{formatMoney(s.taxes_cents)}</span>
        </Link>
        <Link to="/parametres" className="flex items-center justify-between gap-4">
          <span className="flex flex-col gap-0.5"><span className="text-sm">Impôt de la compagnie, estimé</span><span className="text-xs text-muted-foreground">{pctFr(s.income_tax_rate)} du résultat net</span></span>
          <span className="text-sm font-medium tabular-nums">{formatMoney(s.income_tax_cents)}</span>
        </Link>
      </div>
    </Card>
  )
}

export function Dashboard({ user }: { user: SessionUser }) {
  const { data, error } = useApi<Dashboard>('/dashboard')
  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="truncate text-2xl font-semibold tracking-tight">Bonjour {user.name}</h1>
        <NewButton />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {data && (
        <div className="flex flex-col gap-4 lg:gap-6">
          <div className="grid gap-4 lg:grid-cols-3 lg:gap-6">
            <GainsCard d={data} />
            <TodoCard todos={data.todos} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
            <PartnersCard partners={data.partners} year={data.year} />
            <SetAsideCard s={data.set_aside} />
          </div>
        </div>
      )}
    </>
  )
}
