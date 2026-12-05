import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import {
  BarChart3,
  FileSignature,
  FileText,
  FolderKanban,
  Gauge,
  LogOut,
  Menu as MenuIcon,
  Plus,
  Receipt,
  ReceiptText,
  Settings,
  UserRound,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Menu, MenuContent, MenuGroup, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/menu'
import { cn } from '@/lib/utils'

export type SessionUser = { id: number; code: string; name: string; email: string }

type NavItem = { label: string; icon: LucideIcon; to?: string; end?: boolean }
type NavSection = { title?: string; items: NavItem[] }

/** Navigation groupée par sections, avec un sur-titre (façon Harvest). Sans `to` = pas encore construit. */
const sections: NavSection[] = [
  { items: [{ to: '/', label: 'Tableau de bord', icon: Gauge, end: true }] },
  {
    title: 'Ventes',
    items: [
      { to: '/devis', label: 'Devis', icon: FileSignature },
      { to: '/factures', label: 'Factures', icon: FileText },
      { to: '/clients', label: 'Clients', icon: Users },
    ],
  },
  {
    title: 'Production',
    items: [
      { to: '/projets', label: 'Projets', icon: FolderKanban },
      { to: '/pigistes', label: 'Pigistes', icon: UserRound },
    ],
  },
  {
    title: 'Dépenses',
    items: [
      { to: '/depenses', label: 'Dépenses', icon: Receipt },
      { to: '/notes-de-frais', label: 'Notes de frais', icon: ReceiptText },
    ],
  },
  {
    title: 'Finances',
    items: [
      { to: '/comptes-associes', label: 'Comptes associés', icon: Wallet },
      { to: '/rapports', label: 'Rapports', icon: BarChart3 },
    ],
  },
]

/** Bouton « Nouveau » (menu de création). Placé en haut à droite du tableau de bord. */
export function NewButton({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const navigate = useNavigate()
  const go = (to: string) => {
    onNavigate?.()
    navigate(to)
  }
  return (
    <Menu>
      <MenuTrigger render={<Button className={className} />}>
        <Plus /> Nouveau
      </MenuTrigger>
      <MenuContent className="w-56">
        <MenuGroup>
          <MenuLabel>Ventes</MenuLabel>
          <MenuItem onClick={() => go('/devis/nouveau')}><FileSignature /> Devis</MenuItem>
          <MenuItem onClick={() => go('/factures/nouveau')}><FileText /> Facture</MenuItem>
          <MenuItem onClick={() => go('/clients?nouveau=1')}><Users /> Client</MenuItem>
        </MenuGroup>
        <MenuSeparator />
        <MenuGroup>
          <MenuLabel>Production</MenuLabel>
          <MenuItem onClick={() => go('/projets?nouveau=1')}><FolderKanban /> Projet</MenuItem>
          <MenuItem onClick={() => go('/pigistes?nouveau=1')}><UserRound /> Pigiste</MenuItem>
        </MenuGroup>
        <MenuSeparator />
        <MenuGroup>
          <MenuLabel>Dépenses</MenuLabel>
          <MenuItem onClick={() => go('/depenses?nouveau=depense')}><Receipt /> Dépense</MenuItem>
          <MenuItem onClick={() => go('/depenses?nouveau=pigiste')}><UserRound /> Facture de pigiste</MenuItem>
          <MenuItem onClick={() => go('/notes-de-frais?nouveau=1')}><ReceiptText /> Note de frais</MenuItem>
        </MenuGroup>
      </MenuContent>
    </Menu>
  )
}

function NavLinkItem({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const { to, label, icon: Icon, end } = item
  if (!to) {
    return (
      <span title="Bientôt" className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-sidebar-foreground/35">
        <Icon className="size-4" />
        {label}
      </span>
    )
  }
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-sidebar-accent',
          isActive && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
        )
      }
    >
      <Icon className="size-4" />
      {label}
    </NavLink>
  )
}

function Sidebar({ user, onLogout, onNavigate, onClose }: { user: SessionUser; onLogout: () => void; onNavigate?: () => void; onClose?: () => void }) {
  return (
    <>
      <div className="mb-4 flex items-center justify-between px-2">
        <span className="text-lg font-semibold tracking-tight">Studio H1Y</span>
        {onClose && (
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fermer">
            <X />
          </Button>
        )}
      </div>
      <nav className="flex flex-1 flex-col gap-4 overflow-y-auto">
        {sections.map((s, i) => (
          <div key={s.title ?? i} className="flex flex-col gap-0.5">
            {s.title && <div className="px-2 pb-1 text-xs font-medium text-muted-foreground">{s.title}</div>}
            {s.items.map((item) => (
              <NavLinkItem key={item.label} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        ))}
      </nav>
      <div className="mt-4 flex flex-col gap-2 border-t pt-4">
        <NavLinkItem item={{ to: '/parametres', label: 'Paramètres', icon: Settings }} onNavigate={onNavigate} />
        <div className="flex items-center justify-between gap-2 px-2 text-sm">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
              {user.name.slice(0, 1)}
            </span>
            <div className="min-w-0">
              <div className="truncate font-medium">{user.name}</div>
              <div className="truncate text-xs text-muted-foreground">Studio H1Y</div>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onLogout} aria-label="Se déconnecter">
            <LogOut />
          </Button>
        </div>
      </div>
    </>
  )
}

export function Layout({ user, onLogout }: { user: SessionUser; onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  const location = useLocation()

  return (
    <div className="flex min-h-svh">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r bg-sidebar p-4 md:flex">
        <Sidebar user={user} onLogout={onLogout} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:hidden">
          <span className="font-semibold tracking-tight">Studio H1Y</span>
          <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="Menu">
            <MenuIcon />
          </Button>
        </header>
        {open && (
          <div className="fixed inset-0 z-30 md:hidden">
            <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 right-0 flex w-72 flex-col bg-sidebar p-4 shadow-lg">
              <Sidebar user={user} onLogout={onLogout} onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} />
            </div>
          </div>
        )}

        <main key={location.pathname} className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
