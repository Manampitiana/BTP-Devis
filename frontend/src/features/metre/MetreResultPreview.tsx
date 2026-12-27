import { QtyCell } from '../../components/data'
import { Alert } from '../../components/ui'
import type { MetreComputation } from '../../lib/metre'
import { formatParam } from '../../lib/rooms'
import type { Result } from '../../lib/result'

/** Résultat en direct : valeur, formule, paramètres, et raisons de la vérification éventuelle. */
export function MetreResultPreview({ computation }: { computation: Result<MetreComputation> | null }) {
  if (!computation) {
    return <p className="border border-dashed border-trait p-4 text-sm text-doux">Renseignez les données pour voir le calcul.</p>
  }
  if (!computation.ok) {
    return (
      <p role="alert" className="field-error">
        {computation.error}
      </p>
    )
  }
  const { result, reasons } = computation.value
  return (
    <section className="border border-trait bg-beton p-4" aria-label="Résultat du calcul">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-semibold">Quantité</p>
        <p className="text-xl font-semibold">
          <QtyCell value={result.value} unit={result.unit} />
        </p>
      </div>
      <p className="num mt-1 text-xs text-doux">
        {result.formula}
        {Object.keys(result.params).length > 0 && `  ·  ${Object.entries(result.params).map(([k, v]) => `${k} = ${formatParam(v)}`).join('  ·  ')}`}
      </p>
      {reasons.length > 0 && (
        <div className="mt-3">
          <Alert>À vérifier : {reasons.join(' ; ')}.</Alert>
        </div>
      )}
    </section>
  )
}