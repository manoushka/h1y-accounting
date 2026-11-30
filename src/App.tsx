import { useEffect, useState } from 'react'
import { FileText, FolderKanban, Gauge, Receipt, Users, UserRound, Wallet, BarChart3 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const sections = [
  { label: 'Tableau de bord', icon: Gauge },
  { label: 'Clients', icon: Users },
  { label: 'Projets', icon: FolderKanban },
  { label: 'Devis et factures', icon: FileText },
  { label: 'Dépenses', icon: Receipt },
  { label: 'Pigistes', icon: UserRound },
  { label: 'Comptes associés', icon: Wallet },
  { label: 'Rapports', icon: BarChart3 },
]

type Health = { ok: boolean; tables: string[] }

export default function App() {
  const [health, setHealth] = useState<Health | null>(null)
  const [error, setError] = useState<string | null>(null)

  const check = () => {
    setError(null)
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setHealth)
      .catch((e: Error) => setError(e.message))
  }

  useEffect(check, [])

  return (
    <div className="flex min-h-svh">
      <aside className="hidden w-60 shrink-0 border-r bg-sidebar p-4 md:block">
        <div className="mb-6 px-2 text-lg font-semibold tracking-tight">Studio H1Y</div>
        <nav className="flex flex-col gap-1">
          {sections.map(({ label, icon: Icon }) => (
            <span key={label} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-sidebar-foreground/60">
              <Icon className="size-4" />
              {label}
            </span>
          ))}
        </nav>
      </aside>

      <main className="flex-1 p-6 md:p-10">
        <h1 className="text-2xl font-semibold tracking-tight">Studio H1Y</h1>
        <p className="mt-1 text-muted-foreground">Étape 0 — le squelette est en ligne.</p>

        <Card className="mt-8 max-w-xl">
          <CardHeader>
            <CardTitle>Base de données</CardTitle>
            <CardDescription>Vérifie que l'app parle bien à D1.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {error && <p className="text-sm text-destructive">Erreur : {error}</p>}
            {health && (
              <p className="text-sm">
                Connectée — {health.tables.length} tables : {health.tables.join(', ')}
              </p>
            )}
            {!health && !error && <p className="text-sm text-muted-foreground">Vérification…</p>}
            <div>
              <Button variant="outline" onClick={check}>Vérifier à nouveau</Button>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
