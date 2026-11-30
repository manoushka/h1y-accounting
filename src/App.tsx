import { useEffect, useState } from 'react'
import { FileText, FolderKanban, Gauge, LogOut, Receipt, Users, UserRound, Wallet, BarChart3 } from 'lucide-react'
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

const loginErrors: Record<string, string> = {
  non_autorise: "Cette adresse Google n'a pas accès au portail.",
  annule: 'Connexion annulée.',
  etat: 'La connexion a expiré. Réessaie.',
  google: 'Google a refusé la connexion. Réessaie.',
}

type User = { id: number; code: string; name: string; email: string }
type Health = { ok: boolean; tables: string[] }

function Login() {
  const code = new URLSearchParams(window.location.search).get('erreur')
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Studio H1Y</CardTitle>
          <CardDescription>Portail de gestion — accès réservé à Julien et Manon.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {code && <p className="text-sm text-destructive">{loginErrors[code] ?? 'Erreur de connexion.'}</p>}
          <Button size="lg" render={<a href="/api/auth/login" />}>
            Se connecter avec Google
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

function Portal({ user, onLogout }: { user: User; onLogout: () => void }) {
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
      <aside className="hidden w-60 shrink-0 flex-col border-r bg-sidebar p-4 md:flex">
        <div className="mb-6 px-2 text-lg font-semibold tracking-tight">Studio H1Y</div>
        <nav className="flex flex-col gap-1">
          {sections.map(({ label, icon: Icon }) => (
            <span key={label} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-sidebar-foreground/60">
              <Icon className="size-4" />
              {label}
            </span>
          ))}
        </nav>
        <div className="mt-auto flex items-center justify-between gap-2 px-2 pt-4 text-sm">
          <span className="truncate">{user.name}</span>
          <Button variant="ghost" size="icon" onClick={onLogout} aria-label="Se déconnecter">
            <LogOut />
          </Button>
        </div>
      </aside>

      <main className="flex-1 p-6 md:p-10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Bonjour {user.name}</h1>
            <p className="mt-1 text-muted-foreground">Étape 0 — le squelette est en ligne.</p>
          </div>
          <Button variant="outline" size="sm" className="md:hidden" onClick={onLogout}>
            Se déconnecter
          </Button>
        </div>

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

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)

  useEffect(() => {
    fetch('/api/me')
      .then((r) => (r.ok ? r.json() : null))
      .then(setUser)
      .catch(() => setUser(null))
  }, [])

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    setUser(null)
  }

  if (user === undefined) return null
  if (!user) return <Login />
  if (window.location.search) window.history.replaceState(null, '', '/')
  return <Portal user={user} onLogout={logout} />
}
