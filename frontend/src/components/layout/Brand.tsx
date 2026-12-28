import { useEffect } from 'react'
import { useAsyncData } from '../../hooks/useAsyncData'
import { organizationService } from '../../services/organization'

/** Événement émis après l'enregistrement du profil, pour rafraîchir le logo sans recharger la page. */
export const ORGANIZATION_CHANGED = 'organization:changed'

/**
 * Logo de l'entreprise dans la navigation. Sans logo (ou si le profil ne se charge pas), le nom du logiciel reste.
 * compact : en-tête mobile, logo seul (rien s'il n'y en a pas). Sinon : sidebar (logo seul sur tablette).
 */
export function Brand({ compact = false }: { compact?: boolean }) {
  const { data: org, reload } = useAsyncData(() => organizationService.get(), [])

  useEffect(() => {
    window.addEventListener(ORGANIZATION_CHANGED, reload)
    return () => window.removeEventListener(ORGANIZATION_CHANGED, reload)
  }, [reload])

  if (compact) {
    return org?.logo ? <img src={org.logo} alt={org.name} className="mr-3 h-8 max-w-[5rem] shrink-0 object-contain md:hidden" /> : null
  }

  if (org?.logo) {
    return (
      <span className="flex min-w-0 items-center gap-2">
        <img src={org.logo} alt={org.name} className="h-9 max-w-[3rem] shrink-0 object-contain lg:max-w-[5rem]" />
        <span aria-hidden className="hidden truncate text-sm font-semibold lg:block">
          {org.name}
        </span>
      </span>
    )
  }

  return (
    <span className="font-display text-xl font-extrabold" style={{ fontStretch: '85%' }}>
      <span className="lg:hidden">BTP</span>
      <span className="hidden lg:inline">BTP Devis</span>
    </span>
  )
}