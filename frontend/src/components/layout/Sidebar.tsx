import { NavLink, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { cn } from '../../lib/cn'
import { ROLE_LABEL } from '../../lib/permissions'
import { NAV_ITEMS } from './navigation'

const linkBase =
  'flex min-h-touch items-center justify-center gap-3 rounded px-3 text-sm font-medium transition-colors lg:justify-start'

/** Tablette : icônes seules. Ordinateur : libellés complets. Masquée sur mobile. */
export function Sidebar() {
  const { user, can, logout } = useAuth()
  const navigate = useNavigate()
  const items = NAV_ITEMS.filter((i) => can('consulter', i.resource))

  async function handleLogout() {
    await logout()
    navigate('/connexion', { replace: true })
  }

  return (
    <aside className="sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-trait bg-blanc md:flex md:w-16 lg:w-60 print:!hidden">
      <div className="flex h-14 items-center justify-center border-b border-trait lg:justify-start lg:px-5">
        <span className="font-display text-xl font-extrabold" style={{ fontStretch: '85%' }}>
          <span className="lg:hidden">BTP</span>
          <span className="hidden lg:inline">BTP Devis</span>
        </span>
      </div>

      <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto p-2 lg:p-3">
        <ul className="space-y-1">
          {items.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                title={label}
                className={({ isActive }) => cn(linkBase, isActive ? 'bg-encre text-blanc' : 'text-encre hover:bg-beton')}
              >
                <Icon size={18} aria-hidden />
                <span className="sr-only lg:not-sr-only">{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-trait p-2 lg:p-3">
        {user && (
          <p className="mb-2 hidden px-3 lg:block">
            <span className="block truncate text-sm font-semibold">{user.name}</span>
            <span className="block text-xs text-doux">{ROLE_LABEL[user.role]}</span>
          </p>
        )}
        <button type="button" onClick={handleLogout} title="Se déconnecter" className={cn(linkBase, 'w-full text-doux hover:bg-beton hover:text-encre')}>
          <LogOut size={18} aria-hidden />
          <span className="sr-only lg:not-sr-only">Se déconnecter</span>
        </button>
      </div>
    </aside>
  )
}