import { useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { Ellipsis, LogOut } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { cn } from '../../lib/cn'
import { ROLE_LABEL } from '../../lib/permissions'
import { Modal } from '../ui'
import { isNavActive, MOBILE_PRIMARY, NAV_ITEMS } from './navigation'

/** Hauteur de la barre. Chaque entrée est une zone tactile de plus de 44 px. */
const itemBase = 'flex min-h-[68px] w-full flex-col items-center justify-end gap-1 pb-2 text-xs'

/**
 * Navigation mobile : modules autorisés + « Plus » (autres modules et déconnexion).
 * L'entrée active est portée par une bulle qui glisse d'une entrée à l'autre, avec une encoche
 * dans la barre. La bulle dit où l'on est ; elle n'est pas décorative, et reste immobile si
 * l'utilisateur a demandé moins d'animations.
 */
export function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false)
  const { pathname } = useLocation()
  const { user, can, logout } = useAuth()
  const navigate = useNavigate()
  const reduceMotion = useReducedMotion()

  const visible = NAV_ITEMS.filter((i) => can('consulter', i.resource))
  const primary = visible.filter((i) => MOBILE_PRIMARY.includes(i.to))
  const secondary = visible.filter((i) => !MOBILE_PRIMARY.includes(i.to))
  const secondaryActive = secondary.some((i) => isNavActive(i.to, i.end, pathname))

  // Position de l'entrée active parmi les entrées affichées (la dernière est « Plus »). -1 : aucune.
  const moreIndex = primary.length
  const primaryIndex = primary.findIndex((i) => isNavActive(i.to, i.end, pathname))
  const activeIndex = primaryIndex >= 0 ? primaryIndex : secondaryActive ? moreIndex : -1
  const count = primary.length + 1
  const ActiveIcon = activeIndex === moreIndex ? Ellipsis : activeIndex >= 0 ? primary[activeIndex].icon : null

  async function handleLogout() {
    setMoreOpen(false)
    await logout()
    navigate('/connexion', { replace: true })
  }

  return (
    <>
      <nav
        aria-label="Navigation mobile"
        className="fixed inset-x-0 bottom-0 z-30 rounded-t-[14px] border-t border-encre bg-blanc md:hidden print:!hidden"
        style={{ paddingBottom: 'var(--safe-bottom)' }}
      >
        {/* Bulle de l'entrée active : une seule, qui se déplace. Décorative pour les lecteurs d'écran. */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute left-0 top-0"
          style={{ width: `${100 / count}%` }}
          initial={false}
          animate={{ x: `${Math.max(activeIndex, 0) * 100}%`, opacity: activeIndex < 0 ? 0 : 1 }}
          transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}
        >
          {/* Encoche : disque de la couleur du fond qui entame la barre. */}
          <span className="absolute left-1/2 top-0 h-12 w-12 -translate-x-1/2 -translate-y-[calc(50%+4px)] rounded-full border-b border-encre bg-beton" />
          <span className="absolute left-1/2 top-0 flex h-[40px] w-[40px] -translate-x-1/2 -translate-y-[calc(50%+4px)] items-center justify-center rounded-full bg-chantier text-blanc">
            {ActiveIcon && (
              <motion.span
                key={activeIndex}
                initial={reduceMotion ? false : { scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.18 }}
                className="flex"
              >
                <ActiveIcon size={22} aria-hidden />
              </motion.span>
            )}
          </span>
        </motion.div>

        <ul className="grid" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
          {primary.map(({ to, label, shortLabel, icon: Icon, end }, i) => (
            <li key={to}>
              <NavLink to={to} end={end} className={({ isActive }) => cn(itemBase, isActive ? 'font-semibold text-encre' : 'font-medium text-doux')}>
                {/* L'icône de l'entrée active est masquée : c'est la bulle qui la porte. */}
                <Icon size={20} aria-hidden className={cn('transition-opacity', activeIndex === i && 'opacity-0')} />
                {shortLabel ?? label}
              </NavLink>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              className={cn(itemBase, activeIndex === moreIndex ? 'font-semibold text-encre' : 'font-medium text-doux')}
            >
              <Ellipsis size={20} aria-hidden className={cn('transition-opacity', activeIndex === moreIndex && 'opacity-0')} />
              Plus
            </button>
          </li>
        </ul>
      </nav>

      <Modal open={moreOpen} onOpenChange={setMoreOpen} title="Plus" description={user ? `${user.name}, ${ROLE_LABEL[user.role]}` : undefined}>
        <ul>
          {secondary.map(({ to, label, icon: Icon }) => (
            <li key={to} className="border-b border-trait">
              <NavLink
                to={to}
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) => cn('flex min-h-touch items-center gap-3 py-3 text-base', isActive && 'font-semibold text-chantier')}
              >
                <Icon size={20} aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
          <li>
            <button type="button" onClick={handleLogout} className="flex min-h-touch w-full items-center gap-3 py-3 text-base text-doux">
              <LogOut size={20} aria-hidden />
              Se déconnecter
            </button>
          </li>
        </ul>
      </Modal>
    </>
  )
}