import { Link, useMatches } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

/** Chaque route déclare son libellé via `handle: { crumb: 'Projets' }`. */
export interface RouteHandle {
  crumb?: string
}

export function Breadcrumb() {
  const matches = useMatches()
  const crumbs = matches.flatMap((m) => {
    const crumb = (m.handle as RouteHandle | undefined)?.crumb
    return crumb ? [{ label: crumb, to: m.pathname }] : []
  })

  if (crumbs.length === 0) return null

  return (
    <nav aria-label="Fil d’Ariane" className="min-w-0">
      <ol className="flex items-center gap-1 text-sm text-doux">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1
          return (
            <li key={c.to} className="flex min-w-0 items-center gap-1">
              {i > 0 && <ChevronRight size={14} aria-hidden className="shrink-0" />}
              {last ? (
                <span aria-current="page" className="truncate font-medium text-encre">
                  {c.label}
                </span>
              ) : (
                <Link to={c.to} className="hover:text-encre hover:underline">
                  {c.label}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}