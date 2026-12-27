import type { ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { cn } from '../../lib/cn'

interface AlertProps {
  tone?: 'verif' | 'erreur'
  children: ReactNode
  /** Action proposée à droite (ex. « Voir »). */
  action?: ReactNode
}

/** Bandeau d'alerte persistant (prix ancien, donnée manquante). Distinct de Notice, qui confirme une action. */
export function Alert({ tone = 'verif', children, action }: AlertProps) {
  return (
    <div
      role="note"
      className={cn(
        'mb-4 flex flex-wrap items-center justify-between gap-3 border px-3 py-2 text-sm font-medium',
        tone === 'verif' ? 'border-ocre bg-ocre-pale text-ocre' : 'border-brique bg-brique-pale text-brique',
      )}
    >
      <span className="flex items-center gap-2">
        <TriangleAlert size={16} aria-hidden className="shrink-0" />
        {children}
      </span>
      {action}
    </div>
  )
}