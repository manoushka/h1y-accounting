import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { BarChart3, FileText, FolderKanban, Gauge, LogOut, Menu, Receipt, UserRound, Users, Wallet, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

const nav = [
  { to: '/', label: 'Tableau de bord', icon: Gauge, end: true },
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/projets', label: 'Projets', icon: FolderKanban },
  { to: '/pigistes', label: 'Pigistes', icon: UserRound },
  { label: 'Devis et factures', icon: FileText },
  { label: 'Dépenses', icon: Receipt },
  { label: 'Comptes associés', icon: Wallet },
  { label: 'Rapports', icon: BarChart3 },
]

export type SessionUser = { id: number; code: string; name: string; email: string }

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-1">
      {nav.map(({ to, label, icon: Icon, end }) =>
        to ? (
          <NavLink
            key={label}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-sidebar-accent',
                isActive && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
              )
            }
          >
            <Icon className="size-4" />
            {label}
          </NavLink>
        ) : (
          <span key={label} className="flex items-center gap-2 px-2 py-1.5 text-sm text-sidebar-foreground/40">
            <Icon className="size-4" />
            {label}
            <Badge variant="muted" className="ml-auto text-[10px]">Bientôt</Badge>
          </span>
        ),
      )}
    </nav>
  )
}

function UserFooter({ user, onLogout }: { user: SessionUser; onLogout: () => void }) {
  return (
    <div className="mt-auto flex items-center justify-between gap-2 border-t px-2 pt-4 text-sm">
      <div className="min-w-0">
        <div className="truncate font-medium">{user.name}</div>
        <div className="truncate text-xs text-muted-foreground">{user.email}</div>
      </div>
      <Button variant="ghost" size="icon" onClick={onLogout} aria-label="Se déconnecter">
        <LogOut />
      </Button>
    </div>
  )
}

export function Layout({ user, onLogout }: { user: SessionUser; onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  const location = useLocation()

  return (
    <div className="flex min-h-svh">
      {/* Ordinateur */}
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col border-r bg-sidebar p-4 md:flex">
        <div className="mb-6 px-2 text-lg font-semibold tracking-tight">Studio H1Y</div>
        <NavItems />
        <UserFooter user={user} onLogout={onLogout} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Téléphone */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:hidden">
          <span className="font-semibold tracking-tight">Studio H1Y</span>
          <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="Menu">
            <Menu />
          </Button>
        </header>
        {open && (
          <div className="fixed inset-0 z-30 md:hidden">
            <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 right-0 flex w-72 flex-col bg-sidebar p-4 shadow-lg">
              <div className="mb-6 flex items-center justify-between px-2">
                <span className="text-lg font-semibold tracking-tight">Studio H1Y</span>
                <Button variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Fermer">
                  <X />
                </Button>
              </div>
              <NavItems onNavigate={() => setOpen(false)} />
              <UserFooter user={user} onLogout={onLogout} />
            </div>
          </div>
        )}

        <main key={location.pathname} className="mx-auto w-full max-w-5xl flex-1 p-4 md:p-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
