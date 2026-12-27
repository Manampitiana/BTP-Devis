import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface PanelProps {
  as?: 'div' | 'section' | 'article'
  /** Marques de cote aux angles : réservées aux panneaux principaux. */
  cote?: boolean
  className?: string
  children: ReactNode
}

export function Panel({ as: Tag = 'div', cote = false, className, children }: PanelProps) {
  return <Tag className={cn('panel', cote && 'panel-cote', className)}>{children}</Tag>
}