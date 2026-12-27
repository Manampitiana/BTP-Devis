import { NavLink } from 'react-router-dom'
import { cn } from '../../lib/cn'

export interface SectionTab {
  to: string
  label: string
  end?: boolean
}

/** Onglets de sous-sections d'un module (ex. Catalogue : Matériaux, Ouvrages). */
export function SectionTabs({ label, items }: { label: string; items: readonly SectionTab[] }) {
  return (
    <nav aria-label={label} className="mb-6 overflow-x-auto border-b border-trait">
      <ul className="flex gap-1">
        {items.map(({ to, label: text, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'inline-flex min-h-touch items-center truncate border-b-[3px] px-4 text-sm font-medium transition-colors',
                  isActive ? 'border-chantier font-semibold text-encre' : 'border-transparent text-doux hover:text-encre',
                )
              }
            >
              {text}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}