import { TriangleAlert } from 'lucide-react'
import type { MeasureStatus } from '../../lib/formulas'
import { formatQty, type Unit } from '../../lib/units'

/** Quantité avec unité. Une quantité « à vérifier » est signalée par une icône et un libellé. */
export function QtyCell({ value, unit, status }: { value: number; unit: Unit; status?: MeasureStatus }) {
  return (
    <span className="num inline-flex items-center gap-1.5 whitespace-nowrap">
      {status === 'a_verifier' && (
        <span className="inline-flex text-ocre" title="À vérifier par un professionnel">
          <TriangleAlert size={14} aria-hidden />
          <span className="sr-only">À vérifier</span>
        </span>
      )}
      {formatQty(value, unit)}
    </span>
  )
}