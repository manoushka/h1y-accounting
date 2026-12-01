import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useParams, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/page'
import { Layout, type SessionUser } from '@/components/layout'
import { Dashboard } from '@/pages/dashboard'
import { ClientDetail, ClientsList } from '@/pages/clients'
import { ProjectDetail, ProjectsList } from '@/pages/projects'
import { CollaboratorDetail, CollaboratorsList } from '@/pages/collaborators'
import { ExpensesPage } from '@/pages/expenses'
import { ExpenseReportDetail, ExpenseReportPrint, ExpenseReportsList } from '@/pages/expense-reports'
import { PartnersPage, ReportsPage } from '@/pages/finances'
import { DocumentsList } from '@/pages/documents-list'
import { DocumentEditor } from '@/pages/document-editor'
import { DocumentDetail } from '@/pages/document-detail'
import { DocumentPrint, PublicDocument } from '@/pages/document-print'
import { PrivacyPage } from '@/pages/privacy'
import { SettingsPage } from '@/pages/settings'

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
    if (window.location.pathname.startsWith('/d/') || window.location.pathname === '/confidentialite') return
    fetch('/api/me')
      .then((r) => (r.ok ? r.json() : null))
      .then(setUser)
      .catch(() => setUser(null))
  }, [])

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    window.location.href = '/'
  }

  // Pages publiques (confidentialité exigée par Google).
  if (window.location.pathname === '/confidentialite') return <PrivacyPage />

  // Lien client public : pas besoin d'être connecté.
  if (window.location.pathname.startsWith('/d/')) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="/d/:token" element={<PublicDocument />} />
        </Routes>
      </BrowserRouter>
    )
  }

  if (user === undefined) return null
  if (!user) return <Login />
  if (window.location.search.includes('erreur=')) window.history.replaceState(null, '', '/')

  return (
    <BrowserRouter>
      <Routes>
        <Route path="documents/:id/imprimer" element={<DocumentPrint />} />
        <Route path="notes-de-frais/:id/imprimer" element={<ExpenseReportPrint />} />
        <Route element={<Layout user={user} onLogout={logout} />}>
          <Route path="devis" element={<DocumentsList key="devis" type="devis" />} />
          <Route path="devis/nouveau" element={<DocumentEditor key="devis-new" type="devis" />} />
          <Route path="devis/:id" element={<DocumentDetail />} />
          <Route path="devis/:id/modifier" element={<DocumentEditor type="devis" />} />
          <Route path="factures" element={<DocumentsList key="factures" type="facture" />} />
          <Route path="factures/nouveau" element={<DocumentEditor key="facture-new" type="facture" />} />
          <Route path="factures/:id" element={<DocumentDetail />} />
          <Route path="factures/:id/modifier" element={<DocumentEditor type="facture" />} />
          <Route path="parametres" element={<SettingsPage />} />
          <Route index element={<Dashboard user={user} />} />
          <Route path="clients" element={<ClientsList />} />
          <Route path="clients/nouveau" element={<Navigate to="/clients?nouveau=1" replace />} />
          <Route path="clients/:id" element={<ClientDetail />} />
          <Route path="projets" element={<ProjectsList />} />
          <Route path="projets/nouveau" element={<OpenNew base="/projets" />} />
          <Route path="projets/:id" element={<ProjectDetail />} />
          <Route path="projets/:id/modifier" element={<OpenEdit base="/projets" />} />
          <Route path="depenses" element={<ExpensesPage />} />
          <Route path="notes-de-frais" element={<ExpenseReportsList />} />
          <Route path="comptes-associes" element={<PartnersPage />} />
          <Route path="rapports" element={<ReportsPage />} />
          <Route path="notes-de-frais/:id" element={<ExpenseReportDetail />} />
          <Route path="pigistes" element={<CollaboratorsList />} />
          <Route path="pigistes/nouveau" element={<OpenNew base="/pigistes" />} />
          <Route path="pigistes/:id" element={<CollaboratorDetail />} />
          <Route path="pigistes/:id/modifier" element={<OpenEdit base="/pigistes" />} />
          <Route path="*" element={<EmptyState>Page introuvable.</EmptyState>} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

/** Anciennes adresses « /nouveau » et « /modifier » : ouvrent maintenant le panneau latéral. */
function OpenNew({ base }: { base: string }) {
  const [params] = useSearchParams()
  params.set('nouveau', '1')
  return <Navigate replace to={`${base}?${params}`} />
}

function OpenEdit({ base }: { base: string }) {
  const { id } = useParams()
  return <Navigate replace to={`${base}/${id}?modifier=1`} />
}
