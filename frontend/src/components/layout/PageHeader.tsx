import type { ReactNode } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import type { Action, Resource } from '../../lib/permissions'

interface PageHeaderProps {
  title: string
  description?: string
  /** Actions principales de la page, alignées à droite. */
  actions?: ReactNode
  /** Si renseigné, les actions n'apparaissent que pour un profil qui a ce droit. */
  actionsRequire?: { action: Action; resource: Resource }
}

export function PageHeader({ title, description, actions, actionsRequire }: PageHeaderProps) {
  const { can } = useAuth()
  const showActions = actions && (!actionsRequire || can(actionsRequire.action, actionsRequire.resource))
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-encre pb-4 md:mb-8">
      <div>
        <h1>{title}</h1>
        {description && <p className="mt-2 max-w-prose text-doux">{description}</p>}
      </div>
      {showActions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}