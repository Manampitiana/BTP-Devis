import { TriangleAlert } from 'lucide-react'
import { Stamp } from '../../components/ui'
import type { PriceState } from '../../lib/pricing'

/** L'état du prix est toujours dit en toutes lettres, jamais par la couleur seule. */
export function PriceStateStamp({ state, ageDays }: { state: PriceState; ageDays?: number }) {
  if (state === 'ok') return <Stamp tone="ok">À jour</Stamp>
  if (state === 'manquant') return <Stamp tone="erreur">Prix manquant</Stamp>
  return (
    <Stamp tone="verif" icon={<TriangleAlert size={12} aria-hidden />}>
      Prix ancien{ageDays !== undefined ? ` (${ageDays} j)` : ''}
    </Stamp>
  )
}