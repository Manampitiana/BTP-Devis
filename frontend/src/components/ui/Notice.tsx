import type { ReactNode } from 'react'
import { Check } from 'lucide-react'

/** Retour d'action réussie (« Client créé »). Annoncé aux lecteurs d'écran. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="mb-4 flex items-center gap-2 border border-riziere bg-riziere-pale px-3 py-2 text-sm font-medium text-riziere"
    >
      <Check size={16} aria-hidden />
      {children}
    </p>
  )
}