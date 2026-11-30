import { useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/page'
import { Layout, type SessionUser } from '@/components/layout'
import { Dashboard } from '@/pages/dashboard'
import { ClientDetail, ClientForm, ClientsList } from '@/pages/clients'
import { ProjectDetail, ProjectForm, ProjectsList } from '@/pages/projects'
import { CollaboratorDetail, CollaboratorForm, CollaboratorsList } from '@/pages/collaborators'

const loginErrors: Record<string, string> = {
  non_autorise: "Cette adresse Google n'a pas accès au portail.",
  annule: 'Connexion annulée.',
  etat: 'La connexion a expiré. Réessaie.',
  google: 'Google a refusé la connexion. Réessaie.',
}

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

export default function App() {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined)

  useEffect(() => {
    fetch('/api/me')
      .then((r) => (r.ok ? r.json() : null))
      .then(setUser)
      .catch(() => setUser(null))
  }, [])

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    window.location.href = '/'
  }

  if (user === undefined) return null
  if (!user) return <Login />
  if (window.location.search.includes('erreur=')) window.history.replaceState(null, '', '/')

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout user={user} onLogout={logout} />}>
          <Route index element={<Dashboard user={user} />} />
          <Route path="clients" element={<ClientsList />} />
          <Route path="clients/nouveau" element={<ClientForm />} />
          <Route path="clients/:id" element={<ClientDetail />} />
          <Route path="clients/:id/modifier" element={<ClientForm />} />
          <Route path="projets" element={<ProjectsList />} />
          <Route path="projets/nouveau" element={<ProjectForm />} />
          <Route path="projets/:id" element={<ProjectDetail />} />
          <Route path="projets/:id/modifier" element={<ProjectForm />} />
          <Route path="pigistes" element={<CollaboratorsList />} />
          <Route path="pigistes/nouveau" element={<CollaboratorForm />} />
          <Route path="pigistes/:id" element={<CollaboratorDetail />} />
          <Route path="pigistes/:id/modifier" element={<CollaboratorForm />} />
          <Route path="*" element={<EmptyState>Page introuvable.</EmptyState>} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
