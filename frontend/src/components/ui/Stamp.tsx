import type { ReactNode } from 'react'
import { getStatus, type StatusDomain, type StatusTone } from '../../lib/status'

const TONE_CLASS: Record<StatusTone, string> = {
  neutre: 'stamp-neutre',
  ok: 'stamp-ok',
  verif: 'stamp-verif',
  erreur: 'stamp-erreur',
  actif: 'stamp-actif',
}

/** Tampon générique : bordure et teinte, jamais la couleur seule (le libellé porte le sens). */
export function Stamp({ tone = 'neutre', icon, children }: { tone?: StatusTone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={TONE_CLASS[tone]}>
      {icon}
      {children}
    </span>
  )
}

/** Tampon d'un statut métier : `<StatusStamp domain="devis" status="accepte" />`. */
export function StatusStamp({ domain, status }: { domain: StatusDomain; status: string }) {
  const info = getStatus(domain, status)
  return <Stamp tone={info.tone}>{info.label}</Stamp>
}